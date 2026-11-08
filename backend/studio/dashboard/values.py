"""Typed distinct filter choices from saved filters and immutable snapshots."""

import polars as pl
from studio.dashboard.filters import filtered
from studio.dashboard.query import prepared
from studio.serialization import json_safe

PAGE_SIZE = 100


def filter_values(payload):
    definition = payload['definition']
    page = next(p for p in definition['pages'] if p['id'] == payload['pageId'])
    item = next(i for i in page['items'] if i['id'] == payload['itemId'])
    dataset = item['datasetId']
    formulas = [f for f in definition['formulas'] if f['datasetId'] == dataset]
    frame, _ = prepared(payload['sources'][dataset]['path'], formulas)
    column = item['filter']['column']
    schema = frame.collect_schema()
    if column not in schema:
        raise ValueError(f'Filter column unavailable: {column}')
    rules = [
        f
        for f in definition['filters'] + page['filters'] + item['filters']
        if f['datasetId'] == dataset
    ]
    choices = filtered(frame, rules).select(column).unique()
    if payload['search']:
        choices = choices.filter(
            pl.col(column).cast(pl.String).str.contains(payload['search'], literal=True)
        )
    values = (
        choices.sort(column, nulls_last=False)
        .slice(payload['offset'], PAGE_SIZE + 1)
        .collect()[column]
        .to_list()
    )
    return {'values': json_safe(values[:PAGE_SIZE]), 'hasMore': len(values) > PAGE_SIZE}
