"""Reconfiguration reuses the immutable ETL output and never reads sources."""

from copy import deepcopy

import polars as pl
from studio.db import Record, now, session
from studio.notebook_charts import require_columns
from studio.notebook_pivot import validate_cardinality
from studio.notebook_storage import asset_path


def validate_view(resource):
    frame = pl.scan_parquet(asset_path(resource['snapshot']))
    require_columns(frame.collect_schema(), resource['chart'])
    if resource['chart']['kind'] == 'pivot':
        validate_cardinality(frame, resource['chart'])
    resource['generatedAt'] = now()
    return resource


def query_asset(job):
    with session() as db:
        resource = deepcopy(db.get(Record, job['assetId']).data)
    if job.get('view'):
        config = job['viewConfiguration']
        resource['chart'] = config
        resource['snapshot']['type'] = config['kind']
        resource['snapshot']['rowDimensions'] = config['rowDimensions']
        resource['snapshot']['columns'] = (
            config['columns']
            if config['kind'] == 'table'
            else [c['name'] for c in resource['snapshot']['schema']]
        )
    return resource
