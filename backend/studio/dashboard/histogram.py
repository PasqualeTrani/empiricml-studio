"""Comparable full-data histogram bins, with optional categorical groups."""

import polars as pl
from studio.dashboard.tables import MAX_RESULTS, checked
from studio.serialization import json_safe


def histogram(frame, query):
    column = pl.col(query['x'])
    low, high = (
        frame.select(column.min().alias('lo'), column.max().alias('hi'))
        .collect()
        .row(0)
    )
    if low is None:
        return {'columns': ['lower', 'upper', 'count'], 'rows': []}
    groups = query['dimensions']
    width = (high - low) / query['bins'] if high != low else 1
    bins = query['bins'] if high != low else 1
    bucket = ((column - low) / width).floor().clip(0, bins - 1).cast(pl.Int32)
    bin_name = '__dashboard_bin'
    while bin_name in frame.collect_schema():
        bin_name += '_'
    counts = checked(
        frame.with_columns(bucket.alias(bin_name)).group_by(groups + [bin_name]).len()
    )
    categories = counts.select(groups).unique().to_dicts() if groups else [{}]
    if len(categories) * bins > MAX_RESULTS:
        raise ValueError('Histogram cardinality is too high; narrow the filters')
    lookup = {
        tuple(row[g] for g in groups) + (row[bin_name],): row['len']
        for row in counts.to_dicts()
    }
    rows = []
    for category in categories:
        key = tuple(category[g] for g in groups)
        rows.extend(
            {
                **category,
                'lower': low + index * width,
                'upper': low + (index + 1) * width,
                'count': lookup.get(key + (index,), 0),
                'last': index == bins - 1,
            }
            for index in range(bins)
        )
    return json_safe(
        {
            'columns': groups + ['lower', 'upper', 'count'],
            'rows': rows,
            'dimensions': groups,
        }
    )
