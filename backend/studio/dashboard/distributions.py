"""Full-data distributions, density grids and pairwise correlations."""

import polars as pl
from studio.dashboard.histogram import histogram
from studio.dashboard.tables import checked, numeric, result_table
from studio.serialization import json_safe


def distribution(frame, kind, query):
    schema = frame.collect_schema()
    numeric(schema, [query['x']])
    column = pl.col(query['x'])
    frame = frame.filter(column.is_finite())
    groups = query['dimensions']
    if len(groups) > 1:
        raise ValueError('Choose at most one grouping column')
    if kind == 'box':
        expressions = [
            column.min().alias('min'),
            column.quantile(0.25, interpolation='linear').alias('q1'),
            column.median().alias('median'),
            column.quantile(0.75, interpolation='linear').alias('q3'),
            column.max().alias('max'),
        ]
        values = (
            frame.group_by(groups).agg(expressions)
            if groups
            else frame.select(expressions)
        )
        return result_table(checked(values), dimensions=groups)
    return histogram(frame, query)


def scatter(frame, query):
    x, y = query['x'], query['y']
    numeric(frame.collect_schema(), [x, y])
    frame = frame.filter(pl.col(x).is_finite() & pl.col(y).is_finite())
    total = frame.select(pl.len()).collect().item()
    if total <= 10000:
        cols = [pl.col(x).alias('x'), pl.col(y).alias('y')]
        if query['series']:
            cols.append(pl.col(query['series']).alias('series'))
        return result_table(frame.select(cols).collect(), density=False, total=total)
    bounds = (
        frame.select(
            pl.col(x).min().alias('x0'),
            pl.col(x).max().alias('x1'),
            pl.col(y).min().alias('y0'),
            pl.col(y).max().alias('y1'),
        )
        .collect()
        .row(0)
    )
    x0, x1, y0, y1 = bounds
    dx, dy = (x1 - x0) / 100 or 1, (y1 - y0) / 100 or 1
    cells = (
        frame.select(
            ((pl.col(x) - x0) / dx).floor().clip(0, 99).cast(pl.Int32).alias('x'),
            ((pl.col(y) - y0) / dy).floor().clip(0, 99).cast(pl.Int32).alias('y'),
        )
        .group_by('x', 'y')
        .len(name='count')
        .collect()
    )
    return result_table(
        cells, density=True, total=total, bounds=list(bounds), cellSize=[dx, dy]
    )


def correlation(frame, query):
    names = query['columns']
    numeric(frame.collect_schema(), names)
    if len(names) < 2:
        raise ValueError('Select at least two numeric columns')
    pairs = [(a, b) for a in names for b in names]
    expressions = []
    for index, (a, b) in enumerate(pairs):
        valid = pl.col(a).is_finite() & pl.col(b).is_finite()
        expressions.append(
            pl.corr(pl.col(a).filter(valid), pl.col(b).filter(valid)).alias(str(index))
        )
    coefficients = frame.select(expressions).collect().row(0)
    return {
        'columns': ['x', 'y', 'value'],
        'rows': json_safe(
            [
                {'x': a, 'y': b, 'value': coefficients[index]}
                for index, (a, b) in enumerate(pairs)
            ]
        ),
    }
