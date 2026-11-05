"""Windowed pivot groups and direct totals, never a dense pivot matrix."""

import os

import polars as pl
from studio.notebook_query import filter_frame, path_filter
from studio.serialization import json_safe


def column_groups(frame, config):
    dimensions = config['columnDimensions']
    maximum = int(os.environ.get('NOTEBOOK_MAX_PIVOT_COLUMNS', '200'))
    if not dimensions:
        groups = [{}]
    else:
        selected = frame.select(dimensions).unique()
        count = selected.select(pl.len()).collect().item()
        if (count + 1) * len(config['measures']) > maximum:
            raise ValueError(
                f'Pivot exceeds {maximum} resulting columns; filter or change column dimensions'
            )
        groups = selected.sort(dimensions, nulls_last=True).collect().to_dicts()
    if (len(groups) + bool(dimensions)) * len(config['measures']) > maximum:
        raise ValueError(f'Pivot exceeds {maximum} resulting columns; reduce measures')
    return groups


def validate_cardinality(frame, config):
    column_groups(frame, config)
    if config['rowDimensions']:
        check_groups(frame.select(config['rowDimensions'][0]).unique())


def check_groups(groups):
    count = groups.select(pl.len()).collect().item()
    maximum = int(os.environ.get('NOTEBOOK_MAX_PIVOT_GROUPS', '100000'))
    if count > maximum:
        raise ValueError(
            f'Pivot has {count} groups at this level (maximum {maximum}); filter or change row dimensions'
        )
    return count


def measure_expression(measure):
    if measure['aggregate'] == 'count':
        return pl.len()
    value = pl.col(measure['column']).cast(pl.Float64)
    value = value.filter(value.is_not_null() & value.is_finite())
    aggregate = getattr(value, measure['aggregate'])()
    return pl.when(value.len() > 0).then(aggregate).otherwise(None)


def result_key(schema, index):
    key = f'c{index}'
    while key in schema:
        key += '_'
    return key


def result_columns(frame, config):
    groups = column_groups(frame, config)
    dimensions = config['columnDimensions']
    if dimensions:
        groups.append(None)
    columns = []
    for group in groups:
        path = [group[name] for name in dimensions] if group is not None else None
        prefix = (
            ' · '.join(str(v) if v is not None else '∅' for v in path)
            if path
            else 'Totale'
        )
        for measure in config['measures']:
            key = result_key(frame.collect_schema(), len(columns))
            columns.append(
                {
                    'key': key,
                    'label': f'{prefix} · {measure["aggregate"]}({measure["column"] or "*"})',
                    'path': json_safe(path),
                    'measure': measure,
                    'group': group,
                }
            )
    return columns


def column_expression(column):
    expression = measure_expression(column['measure'])
    # Aggregation filters apply to the entire group before evaluating each measure.
    return expression.alias(column['key'])


def aggregate_window(frame, dimensions, groups, columns):
    result = {tuple(row[name] for name in dimensions): {} for row in groups}
    totals = {}
    for column in columns:
        selected = frame
        if column['group']:
            selected = path_filter(
                selected, list(column['group']), list(column['group'].values())
            )
        expression = column_expression(column)
        totals[column['key']] = selected.select(expression).collect().item()
        if dimensions:
            keys = pl.DataFrame(
                groups,
                schema={name: frame.collect_schema()[name] for name in dimensions},
            )
            selected = selected.join(
                keys.lazy(), on=dimensions, how='semi', nulls_equal=True
            )
            rows = (
                selected.group_by(dimensions)
                .agg(expression)
                .collect()
                .iter_rows(named=True)
            )
            for row in rows:
                result[tuple(row[name] for name in dimensions)][column['key']] = row[
                    column['key']
                ]
        else:
            result[()][column['key']] = totals[column['key']]
    return result, totals


def pivot_window(frame, config, query):
    from studio.notebook_pivot_groups import group_window

    frame = filter_frame(frame, query['filters'])
    all_columns = result_columns(frame, config)
    frame = path_filter(frame, config['rowDimensions'], query['path'])
    depth = min(len(query['path']) + 1, len(config['rowDimensions']))
    dimensions = config['rowDimensions'][:depth]
    columns = all_columns[
        query['columnOffset'] : query['columnOffset'] + query['columnLimit']
    ]
    count, groups = group_window(frame, dimensions, query, all_columns)
    values, totals = aggregate_window(frame, dimensions, groups, columns)
    rows = []
    for group in groups:
        path = tuple(group[name] for name in dimensions)
        cells = values[path]
        for column in columns:
            cells.setdefault(
                column['key'], 0 if column['measure']['aggregate'] == 'count' else None
            )
        rows.append(
            {
                'id': None,
                'path': list(path),
                'label': ' · '.join(str(v) if v is not None else '∅' for v in path)
                or 'Totale',
                'expandable': depth < len(config['rowDimensions']),
                'values': cells,
            }
        )
    return json_safe(
        {
            'columns': [
                {k: v for k, v in column.items() if k not in {'measure', 'group'}}
                for column in columns
            ],
            'rows': rows,
            'totals': totals,
            'rowCount': count,
            'columnCount': len(all_columns),
            'offset': query['offset'],
            'columnOffset': query['columnOffset'],
        }
    )
