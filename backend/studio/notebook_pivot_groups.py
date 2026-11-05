"""Stable pivot group ordering with windowed measure sort keys."""

import polars as pl
from studio.notebook_pivot import check_groups, column_expression
from studio.notebook_query import path_filter


def sorted_groups(frame, dimensions, order, columns):
    groups = frame.select(dimensions).unique()
    by_key = {column['key']: column for column in columns}
    for item in order:
        name = item['column']
        if name in dimensions:
            continue
        if name not in by_key:
            raise ValueError(
                'Sort pivot groups by a row dimension or a resulting measure'
            )
        column = by_key[name]
        selected = frame
        if column['group']:
            selected = path_filter(
                selected, list(column['group']), list(column['group'].values())
            )
        values = selected.group_by(dimensions).agg(column_expression(column))
        groups = groups.join(values, on=dimensions, how='left', nulls_equal=True)
        if column['measure']['aggregate'] == 'count':
            groups = groups.with_columns(pl.col(name).fill_null(0))
    names = [item['column'] for item in order]
    remaining = [name for name in dimensions if name not in names]
    return groups.sort(
        [*names, *remaining],
        descending=[*[item['descending'] for item in order], *[False] * len(remaining)],
        nulls_last=True,
    ).select(dimensions)


def group_window(frame, dimensions, query, columns):
    if not dimensions:
        return 1, [{}] if query['offset'] == 0 else []
    count = check_groups(frame.select(dimensions).unique())
    groups = sorted_groups(frame, dimensions, query['sort'], columns)
    return count, groups.slice(query['offset'], query['limit']).collect().to_dicts()
