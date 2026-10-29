"""Static, bounded visualizations of the complete ETL output."""

import json
import math

import polars as pl
from studio.db import now
from studio.notebook_schemas import ChartConfiguration
from studio.notebook_series import missing_value, series_snapshot
from studio.serialization import json_safe

MAX_POINTS = 10_000
MAX_CELLS = 50_000
MAX_BYTES = 2 * 1024 * 1024
LIMIT_MESSAGE = 'Chart limit exceeded; filter or aggregate the data in the ETL'


def require_columns(schema, config):
    names = (
        config['columns'] if config['kind'] == 'table' else [config['x'], *config['y']]
    )
    if config['kind'] == 'histogram':
        names = [config['x']]
    if config.get('group') and config['kind'] not in {'table', 'histogram'}:
        names.append(config['group'])
    if any(name not in schema for name in names):
        raise ValueError(
            'Selected columns are unavailable; update the chart configuration'
        )
    numeric = config['y'] if config['kind'] in {'trend', 'bar', 'scatter'} else []
    if config['kind'] in {'scatter', 'histogram'}:
        numeric = [*numeric, config['x']]
    if any(not schema[name].is_numeric() for name in numeric):
        raise ValueError('Selected measures must be numeric')
    if config['kind'] == 'trend':
        dtype = schema[config['x']]
        if not (dtype.is_numeric() or dtype.is_temporal()):
            raise ValueError('Trend X must be numeric or temporal; cast it in the ETL')
    if any(schema[name].is_nested() for name in names):
        raise ValueError('Flatten nested columns in the ETL before plotting')
    return list(dict.fromkeys(names))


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


def chart_snapshot(frame, configuration):
    config = ChartConfiguration.model_validate(configuration).model_dump()
    schema = frame.collect_schema()
    names = require_columns(schema, config)
    if config['kind'] == 'histogram':
        return histogram(frame, config)
    count = frame.select(pl.len()).collect().item()
    factor = len(names) if config['kind'] == 'table' else len(config['y'])
    limit = MAX_CELLS if config['kind'] == 'table' else MAX_POINTS
    if count * factor > limit:
        raise ValueError(LIMIT_MESSAGE)
    selected = frame.select(names)
    if config['kind'] == 'trend':
        selected = selected.sort(config['x'], maintain_order=True)
    rows = selected.collect().to_dicts()
    if config['kind'] == 'table':
        missing = sum(missing_value(value) for row in rows for value in row.values())
        return {'columns': names, 'rows': json_safe(rows), 'missing': missing}
    return series_snapshot(rows, config)


def generate_chart(frame, job):
    config = job['configuration']
    result = {
        'definition': config['definition'],
        'chart': config['chart'],
        'snapshot': chart_snapshot(frame, config['chart']),
        'inputVersions': job['inputVersions'],
        'generatedAt': now(),
    }
    if (
        len(json.dumps(result, ensure_ascii=False, allow_nan=False).encode())
        > MAX_BYTES
    ):
        raise ValueError(LIMIT_MESSAGE)
    return result
