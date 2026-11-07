"""Bounded result materialization and paginated detail tables."""

import os

import polars as pl
from studio.serialization import json_safe

MAX_RESULTS = int(os.environ.get('DASHBOARD_MAX_RESULTS', '10000'))


def checked(frame):
    result = frame.limit(MAX_RESULTS + 1).collect()
    if result.height > MAX_RESULTS:
        raise ValueError(f'Result exceeds {MAX_RESULTS} entries; narrow the filters')
    return result


def result_table(frame, **metadata):
    return {'columns': frame.columns, 'rows': json_safe(frame.to_dicts()), **metadata}


def numeric(schema, names):
    if not names or any(
        name not in schema or not schema[name].is_numeric() for name in names
    ):
        raise ValueError('Select available numeric columns')


def sort_result(frame, query, allowed):
    if query['sort']:
        if query['sort'] not in allowed:
            raise ValueError('Sort column unavailable')
        frame = frame.sort(
            query['sort'], descending=query['descending'], nulls_last=True
        )
    return frame


def table(frame, query):
    columns = query['columns'] or frame.collect_schema().names()
    if query['search']:
        frame = frame.filter(
            pl.any_horizontal(
                [
                    pl.col(c)
                    .cast(pl.String)
                    .str.contains(query['search'], literal=True)
                    for c in columns
                ]
            )
        )
    total = frame.select(pl.len()).collect().item()
    page = (
        sort_result(frame.select(columns), query, columns)
        .slice(query['offset'], 100)
        .collect()
    )
    return result_table(page, total=total, offset=query['offset'])
