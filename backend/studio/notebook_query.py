"""Bounded, stable windows over immutable Parquet snapshots."""

import json

import polars as pl
from studio.notebook_schemas import NotebookQuery
from studio.notebook_storage import asset_path
from studio.serialization import json_safe

MAX_RESPONSE_BYTES = 1024 * 1024
CELL_PREVIEW_BYTES = 512


def row_identifier(schema):
    name = '__notebook_row__'
    while name in schema:
        name += '_'
    return name


def filter_frame(frame, filters):
    schema = frame.collect_schema()
    for item in filters:
        name, operation, value = item['column'], item['operator'], item['value']
        if name not in schema:
            raise ValueError(f'Filter column unavailable: {name}')
        column = pl.col(name)
        literal = pl.lit(value).cast(schema[name], strict=True)
        if operation == 'contains':
            expression = column.cast(pl.String).str.contains(str(value), literal=True)
        elif operation == 'isNull' or (operation == 'eq' and value is None):
            expression = column.is_null()
        else:
            expressions = {
                'eq': column == literal,
                'ne': column != literal,
                'gt': column > literal,
                'gte': column >= literal,
                'lt': column < literal,
                'lte': column <= literal,
            }
            expression = expressions[operation]
        frame = frame.filter(expression)
    return frame


def path_filter(frame, dimensions, path):
    if len(path) > len(dimensions):
        raise ValueError('Pivot group path exceeds configured dimensions')
    return filter_frame(
        frame,
        [
            {'column': name, 'operator': 'eq', 'value': value}
            for name, value in zip(dimensions, path, strict=False)
        ],
    )


def table_window(frame, config, query):
    schema = frame.collect_schema()
    row_id = row_identifier(schema)
    frame = frame.with_row_index(row_id)
    frame = filter_frame(frame, query['filters'])
    if config['kind'] == 'pivot':
        frame = path_filter(frame, config['rowDimensions'], query['path'])
        if query['columnPath'] is not None:
            frame = path_filter(frame, config['columnDimensions'], query['columnPath'])
    names = config['columns'] if config['kind'] == 'table' else list(schema)
    count = frame.select(pl.len()).collect().item()
    order = query['sort']
    if any(item['column'] not in schema for item in order):
        raise ValueError('Sort column unavailable')
    keys = [item['column'] for item in order]
    frame = frame.sort(
        [*keys, row_id],
        descending=[*[item['descending'] for item in order], False],
        nulls_last=True,
    )
    selected = names[
        query['columnOffset'] : query['columnOffset'] + query['columnLimit']
    ]
    rows = (
        frame.select([row_id, *selected])
        .slice(query['offset'], query['limit'])
        .collect()
    )
    return {
        'columns': [{'key': name, 'label': name} for name in selected],
        'rows': [
            {'id': row[row_id], 'values': {name: row[name] for name in selected}}
            for row in json_safe(rows.to_dicts())
        ],
        'rowCount': count,
        'columnCount': len(names),
        'offset': query['offset'],
        'columnOffset': query['columnOffset'],
    }


def bounded_result(result):
    for row in result['rows']:
        for name, value in row['values'].items():
            encoded = json.dumps(value, ensure_ascii=False).encode()
            if len(encoded) > CELL_PREVIEW_BYTES:
                row['values'][name] = {
                    'largeCell': True,
                    'bytes': len(encoded),
                    'preview': encoded[:256].decode(errors='replace'),
                }
    while (
        len(json.dumps(result, ensure_ascii=False, allow_nan=False).encode())
        > MAX_RESPONSE_BYTES - 2048
    ):
        if len(result['rows']) <= 1:
            raise ValueError(
                'A query descriptor exceeds 1 MiB; reduce dimensions or column names'
            )
        result['rows'].pop()
    result['nextOffset'] = result['offset'] + len(result['rows'])
    return result


def execute_query(asset, body):
    query = NotebookQuery.model_validate(body).model_dump()
    frame = pl.scan_parquet(asset_path(asset['snapshot']))
    if query['mode'] == 'cell':
        if query['column'] not in frame.collect_schema() or query['rowId'] is None:
            raise ValueError('Select a valid cell')
        result = frame.select(query['column']).slice(query['rowId'], 1).collect()
        if not result.height:
            raise ValueError('Cell row is unavailable')
        return {'cell': json_safe(result.item())}
    if query['mode'] == 'pivot':
        from studio.notebook_pivot import pivot_window

        if asset['chart']['kind'] != 'pivot':
            raise ValueError('This snapshot is not a pivot view')
        result = pivot_window(frame, asset['chart'], query)
    else:
        result = table_window(frame, asset['chart'], query)
    return bounded_result(result)
