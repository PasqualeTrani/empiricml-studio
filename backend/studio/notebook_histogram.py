"""Full-input equal-width histogram aggregation in Polars."""

import math

import polars as pl


def histogram(frame, config):
    column = pl.col(config['x']).cast(pl.Float64)
    valid = column.is_not_null() & column.is_finite()
    stats = (
        frame.select(
            column.filter(valid).min().alias('low'),
            column.filter(valid).max().alias('high'),
            (~valid.fill_null(False)).sum().alias('missing'),
        )
        .collect()
        .row(0, named=True)
    )
    low, high = stats['low'], stats['high']
    if low is None:
        return {'bins': [], 'missing': stats['missing']}
    count = config['bins']
    width = (high - low) / count if high != low else 1.0
    if not math.isfinite(width) or width <= 0:
        raise ValueError(
            'Histogram range is not representable; rescale the data in the ETL'
        )
    bucket = ((column - low) / width).floor().clip(0, count - 1).cast(pl.Int64)
    frequencies = dict(
        frame.filter(valid)
        .select(bucket.alias('bin'))
        .group_by('bin')
        .len()
        .collect()
        .iter_rows()
    )
    return {
        'bins': [
            {
                'start': low + index * width,
                'end': low + (index + 1) * width,
                'count': frequencies.get(index, 0),
            }
            for index in range(count)
        ],
        'missing': stats['missing'],
    }
