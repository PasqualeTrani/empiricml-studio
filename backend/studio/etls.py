"""Project ETL and connector persistence within caller-owned transactions."""

import re
import unicodedata
from copy import deepcopy

from fastapi import HTTPException
from sqlalchemy import text
from studio.connector_catalog import validate_configuration
from studio.connector_secrets import decrypt, encrypt, public_connector
from studio.db import insert, update
from studio.etl_graph import graph_order, node_inputs
from studio.etl_validation import validate_node
from studio.records import records, require

NOTEBOOK_PREVIEWS = {'notebook-preview', 'notebook-schemas'}
ETL_JOBS = (
    NOTEBOOK_PREVIEWS
    | {'notebook-run', 'notebook-query'}
    | {'etl-run', 'etl-preview', 'connector-test', 'dataset-refresh'}
)


def filename(name):
    normalized = (
        unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower()
    )
    return (
        re.sub(r'[^a-z0-9]+', '-', normalized).strip('-')[:100] or 'etl'
    ) + '-data.parquet'


def save_connector(db, project_id, body, existing=None):
    require(db, project_id, 'project')
    if existing and body.kind != existing.data['kind']:
        raise ValueError('Connector family is immutable; create a new connector')
    secrets = decrypt(existing.data) if existing else {}
    for key, value in body.secrets.items():
        if value:
            secrets[key] = value
        else:
            secrets.pop(key, None)
    validate_configuration(body, secrets)
    values = {
        'name': body.name,
        'description': body.description,
        'kind': body.kind,
        'configuration': body.configuration,
        'encryptedSecrets': encrypt(secrets),
        'configuredSecrets': sorted(secrets),
        'projectId': project_id,
    }
    if existing:
        update(existing, **values)
        return public_connector(existing.data)
    return public_connector(insert(db, 'connector', values, project_id))


def save_etl(db, project_id, body, existing=None):
    require(db, project_id, 'project')
    for node in body.definition.nodes:
        dataset_id = node.parameters.get('datasetId')
        if dataset_id:
            record = require(db, dataset_id, 'project-dataset')
            if record.parent_id != project_id:
                raise ValueError(f'Node {node.id}: dataset belongs to another project')
    values = {
        **body.model_dump(),
        'projectId': project_id,
        'filename': filename(body.name),
    }
    if existing:
        update(existing, **values)
        return existing.data
    return insert(db, 'etl', {**values, 'latestDatasetId': None}, project_id)


def etl_summary(data):
    return {key: value for key, value in data.items() if key != 'definition'}


def project_sources(db, project_id):
    from studio.project_datasets import dataset_summary

    return {
        'datasets': [
            dataset_summary(db, r) for r in records(db, 'project-dataset', project_id)
        ],
        'etls': [etl_summary(record.data) for record in records(db, 'etl', project_id)],
        'connectors': [
            public_connector(record.data)
            for record in records(db, 'connector', project_id)
        ],
    }


def public_job(data):
    if data.get('cacheKey') and data.get('status') == 'completed':
        from studio.notebook_cache import read_result

        result = read_result(data)
        data = {**data, 'result': result}
        if result is None:
            data = {
                **data,
                'status': 'expired',
                'error': 'Query expired; request the window again',
            }
    return {
        key: value
        for key, value in data.items()
        if key
        not in {
            'connectors',
            'configuration',
            'datasets',
            'output',
            'localInput',
            'asset',
            'query',
            'cacheKey',
            'viewConfiguration',
        }
    }


def submit_etl(db, identifier, body, kind):
    # Serialize the check and insertion across concurrent API requests.
    db.execute(text('BEGIN IMMEDIATE'))
    record = require(db, identifier, 'etl')
    if kind == 'etl-run' and any(
        r.data['status'] in {'queued', 'running'} for r in records(db, kind, identifier)
    ):
        raise HTTPException(409, 'This ETL already has an active run')
    config = save_etl(db, record.parent_id, body.etl, record)
    target = body.nodeId if kind == 'etl-preview' else None
    snapshots = snapshot_inputs(db, record.parent_id, config['definition'], target)
    output = etl_output(db, record) if kind == 'etl-run' else None
    payload = insert(
        db,
        kind,
        {
            'configuration': deepcopy(config),
            'connectors': {},
            'datasets': snapshots,
            'output': output,
            'inputVersions': {key: value['id'] for key, value in snapshots.items()},
            'nodeId': target,
            'status': 'queued',
            'error': None,
            'result': None,
            'name': config['name'],
            'projectId': record.parent_id,
        },
        identifier,
    )
    return public_job(payload)


def snapshot_inputs(db, project_id, definition, target):
    order, incoming, disconnected = graph_order(definition, target)
    if not target and disconnected:
        raise ValueError(f'edges: disconnected nodes: {", ".join(disconnected)}')
    nodes = {node['id']: node for node in definition['nodes']}
    snapshots = {}
    for node_id in order:
        node = nodes[node_id]
        if node.get('configured', True) is False:
            raise ValueError(f'Node {node_id}: needs configuration')
        node_inputs(node, incoming[node_id])
        if node['operation'] == 'extract':
            dataset_id, snapshot = snapshot_dataset(db, project_id, node)
            snapshots[dataset_id] = snapshot
        else:
            validate_node(node)
    return snapshots


def etl_output(db, record):
    from studio.project_datasets import output_snapshot

    dataset_id = record.data.get('outputDatasetId')
    if not dataset_id:
        output_dataset = insert(
            db,
            'project-dataset',
            {
                'name': record.data['name'],
                'description': '',
                'projectId': record.parent_id,
                'origin': 'etl',
                'source': {'etlId': record.id},
                'currentVersionId': None,
            },
            record.parent_id,
        )
        dataset_id = output_dataset['id']
        db.flush()
        update(record, outputDatasetId=dataset_id)
    return output_snapshot(db, require(db, dataset_id, 'project-dataset').data)


def submit_test(db, identifier):
    record = require(db, identifier, 'connector')
    from studio.browser_inputs import browser_connector

    if browser_connector(record.data):
        raise ValueError('Verify access to this folder in the browser on your computer')
    return public_job(
        insert(
            db,
            'connector-test',
            {
                'configuration': {},
                'connectors': {identifier: deepcopy(record.data)},
                'status': 'queued',
                'error': None,
                'result': None,
                'name': record.data['name'],
                'projectId': record.parent_id,
            },
            identifier,
        )
    )


def snapshot_dataset(db, project_id, node):
    if set(node['parameters']) != {'datasetId'}:
        raise ValueError('Extract requires only datasetId')
    dataset_id = node['parameters']['datasetId']
    dataset = require(db, dataset_id, 'project-dataset')
    if dataset.parent_id != project_id:
        raise ValueError('Dataset belongs to another project')
    version_id = dataset.data.get('currentVersionId')
    if not version_id:
        raise ValueError('Dataset has no ready version')
    return dataset_id, deepcopy(require(db, version_id, 'dataset').data)
