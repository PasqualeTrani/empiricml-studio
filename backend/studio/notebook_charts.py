"""Polars-only snapshot preparation with immutable PNG and Parquet output."""

import polars as pl
from studio.db import now
from studio.notebook_schemas import ChartConfiguration
from studio.notebook_storage import (
    check_storage,
    descriptor,
    publish_file,
    storage_directory,
)


def selected_columns(config):
    kind = config['kind']
    if kind == 'table':
        names, numeric = config['columns'], []
    elif kind == 'pivot':
        names = config['rowDimensions'] + config['columnDimensions']
        numeric = [m['column'] for m in config['measures'] if m['aggregate'] != 'count']
        names = [*names, *numeric]
    else:
        names = [config['x']] if kind == 'histogram' else [config['x'], *config['y']]
        if config.get('group') and kind != 'histogram':
            names.append(config['group'])
        numeric = [config['x']] if kind == 'histogram' else list(config['y'])
        if kind == 'scatter':
            numeric.append(config['x'])
    return names, numeric


def require_columns(schema, config):
    names, numeric = selected_columns(config)
    if any(name not in schema for name in names):
        raise ValueError(
            'Selected columns are unavailable; update the chart configuration'
        )
    if any(not schema[name].is_numeric() for name in numeric):
        raise ValueError('Selected measures must be numeric')
    if config['kind'] == 'trend' and not (
        schema[config['x']].is_numeric() or schema[config['x']].is_temporal()
    ):
        raise ValueError('Trend X must be numeric or temporal; cast it in the ETL')
    if any(schema[name].is_nested() for name in names):
        raise ValueError('Flatten nested columns in the ETL before plotting')
    return list(dict.fromkeys(names))


def generate_chart(frame, job):
    configuration = job['configuration']
    config = ChartConfiguration.model_validate(configuration['chart']).model_dump()
    schema = frame.collect_schema()
    names = require_columns(schema, config)
    directory = storage_directory(job['notebookId'], job['id'])
    directory.mkdir(parents=True, exist_ok=True)
    check_storage(directory)
    if config['kind'] in {'table', 'pivot'}:
        snapshot = save_table(frame, directory, config)
    else:
        from studio.notebook_png import render_png

        path = directory / 'chart.png'
        temporary = path.with_suffix('.partial')
        try:
            stats = render_png(frame.select(names), config, temporary)
            check_storage(directory)
            publish_file(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
        snapshot = descriptor(path, type='png', width=1600, height=1000, **stats)
    return {
        'formatVersion': 2,
        'definition': configuration['definition'],
        'chart': config,
        'snapshot': snapshot,
        'inputVersions': job['inputVersions'],
        'generatedAt': now(),
    }


def save_table(frame, directory, config):
    path = directory / 'data.parquet'
    temporary = path.with_suffix('.partial')
    try:
        frame.sink_parquet(temporary)
        check_storage(directory)
        saved = pl.scan_parquet(temporary)
        schema = saved.collect_schema()
        count = saved.select(pl.len()).collect().item()
        if config['kind'] == 'pivot':
            from studio.notebook_pivot import validate_cardinality

            validate_cardinality(saved, config)
        publish_file(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)
    return descriptor(
        path,
        type=config['kind'],
        rowCount=count,
        missing=0,
        rowDimensions=config['rowDimensions'],
        columns=config['columns'] if config['kind'] == 'table' else list(schema),
        schema=[{'name': name, 'type': str(dtype)} for name, dtype in schema.items()],
    )
