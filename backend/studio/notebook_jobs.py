"""Notebook-owned jobs and immutable chart resources; no reusable datasets."""

import shutil
from copy import deepcopy

from fastapi import HTTPException
from sqlalchemy import event, text
from studio.db import DATA_DIR, Record, insert, update
from studio.etl_analysis import schema_snapshot
from studio.etls import public_job, snapshot_inputs
from studio.records import require


def submit(db, notebook_id, body, kind):
    db.execute(text('BEGIN IMMEDIATE'))
    notebook = require(db, notebook_id, 'diagram')
    definition = body if kind == 'notebook-schemas' else body.definition
    graph = definition.model_dump()
    node_id = getattr(body, 'nodeId', None)
    chart = getattr(body, 'chart', None)
    if kind == 'notebook-schemas':
        sources = schema_snapshot(db, notebook.parent_id, graph)
        datasets, issues = sources['datasets'], sources['issues']
    else:
        datasets = snapshot_inputs(db, notebook.parent_id, graph, node_id)
        issues = {}
    return public_job(
        insert(
            db,
            kind,
            {
                'configuration': {
                    'definition': graph,
                    'chart': chart.model_dump() if chart else None,
                },
                'connectors': {},
                'datasets': datasets,
                'issues': issues,
                'inputVersions': {key: value['id'] for key, value in datasets.items()},
                'nodeId': node_id,
                'notebookId': notebook_id,
                'projectId': notebook.parent_id,
                'status': 'queued',
                'error': None,
                'result': None,
            },
            notebook_id,
        )
    )


def asset(db, notebook_id, asset_id):
    require(db, notebook_id, 'diagram')
    resource = require(db, asset_id, 'notebook-chart')
    if resource.parent_id != notebook_id:
        raise HTTPException(404, 'Chart does not belong to this Notebook')
    return resource.data


def validate_assets(db, definition, notebook_id):
    for shape in definition.shapes:
        if shape.kind == 'chart':
            asset(db, notebook_id, shape.snapshotId)


def copy_notebook(db, notebook_id, body):
    original = require(db, notebook_id, 'diagram')
    validate_assets(db, body.definition, notebook_id)
    definition = deepcopy(body.definition.model_dump())
    copy = insert(
        db,
        'diagram',
        {
            'title': body.title,
            'definition': definition,
            'projectId': original.parent_id,
            'revision': 1,
        },
        original.parent_id,
    )
    event.listen(
        db,
        'after_rollback',
        lambda _: shutil.rmtree(
            DATA_DIR / 'notebooks' / copy['id'], ignore_errors=True
        ),
        once=True,
    )
    copied = {}
    for shape in definition['shapes']:
        if shape['kind'] != 'chart':
            continue
        identifier = shape['snapshotId']
        if identifier not in copied:
            values = deepcopy(asset(db, notebook_id, identifier))
            from uuid import uuid4

            from studio.notebook_storage import copy_files

            values = copy_files(values, copy['id'], uuid4().hex)
            copied[identifier] = insert(db, 'notebook-chart', values, copy['id'])['id']
        shape['snapshotId'] = copied[identifier]
    update(db.get(Record, copy['id']), definition=definition)
    return db.get(Record, copy['id']).data


def submit_query(db, notebook_id, asset_id, body):
    from studio.notebook_cache import cache_key

    resource = asset(db, notebook_id, asset_id)
    if resource.get('formatVersion') != 2 or resource['snapshot']['type'] == 'png':
        raise HTTPException(
            422,
            'This resource has no queryable snapshot; explicitly regenerate legacy tables',
        )
    query = body.model_dump()
    return public_job(
        insert(
            db,
            'notebook-query',
            {
                'notebookId': notebook_id,
                'assetId': asset_id,
                'query': query,
                'cacheKey': cache_key(asset_id, query),
                'status': 'queued',
                'error': None,
                'result': None,
                'inputVersions': {},
            },
            notebook_id,
        )
    )


def cancel_query(db, notebook_id, query_id):
    require(db, notebook_id, 'diagram')
    record = require(db, query_id, 'notebook-query')
    if record.parent_id != notebook_id:
        raise HTTPException(404, 'Query does not belong to this Notebook')
    if record.data['status'] in {'queued', 'running'}:
        update(record, status='cancelled', error='Query cancelled')


def create_view(db, notebook_id, asset_id, body):
    resource = deepcopy(asset(db, notebook_id, asset_id))
    if (
        resource.get('formatVersion') != 2
        or resource['snapshot']['type'] == 'png'
        or body.kind not in {'table', 'pivot'}
    ):
        raise HTTPException(
            422, 'Only Parquet snapshots support new table or pivot views'
        )
    # Validation and cardinality checks run in the query lane, on the saved file.
    return public_job(
        insert(
            db,
            'notebook-query',
            {
                'notebookId': notebook_id,
                'assetId': asset_id,
                'viewConfiguration': body.model_dump(),
                'view': True,
                'status': 'queued',
                'error': None,
                'result': None,
                'inputVersions': {},
            },
            notebook_id,
        )
    )
