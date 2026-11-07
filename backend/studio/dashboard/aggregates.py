"""Grouped measures, temporal indicators and pivot totals."""

from datetime import datetime

import polars as pl
from studio.dashboard.tables import MAX_RESULTS, checked, result_table, sort_result
from studio.serialization import json_safe


def kpi(frame, query, expressions):
    previous = None
    current = frame
    if query['dateColumn']:
        dtype = frame.collect_schema().get(query['dateColumn'])
        if dtype is None or not dtype.is_temporal() or len(query['interval']) != 2:
            raise ValueError(
                'Temporal KPI requires a date column and an explicit interval'
            )
        start, end = [datetime.fromisoformat(value) for value in query['interval']]
        if end <= start:
            raise ValueError('KPI interval must have positive duration')
        column = pl.col(query['dateColumn'])
        current = frame.filter(
            (column >= pl.lit(start).cast(dtype)) & (column < pl.lit(end).cast(dtype))
        )
        previous = (
            frame.filter(
                (column >= pl.lit(start - (end - start)).cast(dtype))
                & (column < pl.lit(start).cast(dtype))
            )
            .select(expressions[0])
            .collect()
            .item()
        )
    value = current.select(expressions[0]).collect().item()
    base = previous if query['dateColumn'] else query['target']
    delta = value - base if value is not None and base is not None else None
    percent = delta / abs(base) * 100 if delta is not None and base else None
    return json_safe(
        {
            'value': value,
            'base': base,
            'delta': delta,
            'percent': percent,
            'success': (delta >= 0 if query['direction'] == 'up' else delta <= 0)
            if delta is not None
            else None,
        }
    )


def pivot(frame, result, dimensions, expressions):
    # Totals are computed from underlying rows, never by summing averages.
    from json import dumps

    row_dimensions, column_dimension = dimensions[:-1], dimensions[-1]
    row_totals = checked(frame.group_by(row_dimensions).agg(expressions))
    column_totals = checked(frame.group_by(column_dimension).agg(expressions))
    measures = [expression.meta.output_name() for expression in expressions]
    categories = result[column_dimension].unique(maintain_order=True).to_list()
    labels = {
        (
            dumps(category, default=str),
            measure,
        ): f'{dumps(category, ensure_ascii=False, default=str)} · {measure}'
        for category in categories
        for measure in measures
    }
    total_labels = {measure: f'Total · {measure}' for measure in measures}
    if row_totals.height * (len(labels) + len(total_labels)) > MAX_RESULTS:
        raise ValueError(f'Pivot exceeds {MAX_RESULTS} cells; narrow the filters')
    rows = {}
    for row in row_totals.to_dicts():
        key = dumps([row[d] for d in row_dimensions], default=str)
        rows[key] = {
            **{d: row[d] for d in row_dimensions},
            **{label: None for label in labels.values()},
            **{total_labels[m]: row[m] for m in measures},
        }
    for row in result.to_dicts():
        key = dumps([row[d] for d in row_dimensions], default=str)
        for measure in measures:
            rows[key][labels[(dumps(row[column_dimension], default=str), measure)]] = (
                row[measure]
            )
    totals = {}
    for row in column_totals.to_dicts():
        for measure in measures:
            totals[labels[(dumps(row[column_dimension], default=str), measure)]] = row[
                measure
            ]
    grand = frame.select(expressions).collect().to_dicts()[0]
    totals.update({total_labels[m]: grand[m] for m in measures})
    return json_safe(
        {
            'columns': row_dimensions
            + list(labels.values())
            + list(total_labels.values()),
            'rows': list(rows.values()),
            'totals': totals,
            'grandTotals': grand,
            'rowTotals': row_totals.to_dicts(),
        }
    )


def grouped(frame, item, expressions):
    kind, query = item['kind'], item['query']
    dimensions = list(
        dict.fromkeys(
            query['dimensions'] + ([query['series']] if query['series'] else [])
        )
    )
    if not dimensions or (kind in {'heatmap', 'pivot'} and len(dimensions) < 2):
        raise ValueError('Configure the required dimensions')
    if query['search']:
        frame = frame.filter(
            pl.any_horizontal(
                [
                    pl.col(d)
                    .cast(pl.String)
                    .str.contains(query['search'], literal=True)
                    for d in dimensions
                ]
            )
        )
    grouped = frame.group_by(dimensions).agg(expressions)
    if kind != 'pivot':
        grouped = sort_result(grouped, query, grouped.collect_schema().names())
    result = checked(grouped)
    if kind in {'pie', 'donut'} and result.filter(pl.col('value:0') < 0).height:
        raise ValueError('Pie measures must be non-negative')
    if kind == 'pivot':
        return pivot_page(pivot(frame, result, dimensions, expressions), query)
    return result_table(result, dimensions=dimensions)


def pivot_page(data, query):
    rows = data['rows']
    sort = query['sort']
    if sort.startswith('value:'):
        sort = f'Total · {sort}'
    if sort and sort not in data['columns']:
        raise ValueError('Pivot sort column unavailable')
    if sort and rows:
        rows = (
            pl.DataFrame(rows)
            .sort(sort, descending=query['descending'], nulls_last=True)
            .to_dicts()
        )
    return {
        **data,
        'total': len(rows),
        'offset': query['offset'],
        'rows': rows[query['offset'] : query['offset'] + 100],
    }
