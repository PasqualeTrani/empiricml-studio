"""Notebook-owned jobs and immutable chart resources; no reusable datasets."""

from copy import deepcopy

from fastapi import HTTPException
from sqlalchemy import text
from studio.db import Record, insert, update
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
    copied = {}
    for shape in definition['shapes']:
        if shape['kind'] != 'chart':
            continue
        identifier = shape['snapshotId']
        if identifier not in copied:
            values = deepcopy(asset(db, notebook_id, identifier))
            copied[identifier] = insert(db, 'notebook-chart', values, copy['id'])['id']
        shape['snapshotId'] = copied[identifier]
    update(db.get(Record, copy['id']), definition=definition)
    return db.get(Record, copy['id']).data
