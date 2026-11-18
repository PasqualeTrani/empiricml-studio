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

ETL_JOBS = {'etl-run', 'etl-preview', 'connector-test', 'datascript-run'}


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
        if node.operation == 'pipeline' and node.parameters.get('pipelineId'):
            pipeline = require(db, node.parameters['pipelineId'], 'trained-pipeline')
            if pipeline.parent_id != project_id:
                raise ValueError(f'Node {node.id}: pipeline belongs to another project')
        dataset_id = node.parameters.get('datasetId')
        if dataset_id:
            record = require(db, dataset_id, 'project-dataset')
            if record.parent_id != project_id:
                raise ValueError(f'Node {node.id}: dataset belongs to another project')
    values = {
        **body.model_dump(exclude={'datasetSettings'}),
        'projectId': project_id,
        'filename': filename(body.name),
    }
    if existing:
        configure_output(db, existing, body)
        update(existing, **values)
        return existing.data
    created = insert(db, 'etl', {**values, 'latestDatasetId': None}, project_id)
    db.flush()
    from studio.project_datasets import create_output

    record = require(db, created['id'])
    create_output(
        db,
        record,
        'etl',
        body.datasetSettings.model_dump() if body.datasetSettings else None,
    )
    return record.data


def configure_output(db, producer, body):
    from studio.project_datasets import configure

    identifier = producer.data.get('outputDatasetId')
    if not identifier:
        return
    dataset = require(db, identifier, 'project-dataset')
    if body.datasetSettings:
        configure(db, dataset, body.datasetSettings.model_dump())
    # The draft output starts with the editor's placeholder name. Follow draft
    # renames only while that default remains untouched and no data is published.
    if (
        not dataset.data.get('currentVersionId')
        and dataset.data['name'] == producer.data['name']
        and body.name != producer.data['name']
    ):
        update(dataset, name=body.name, revision=dataset.data.get('revision', 1) + 1)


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
            'projectFiles',
            'asset',
            'query',
            'cacheKey',
            'viewConfiguration',
            'models',
        }
    }


def submit_etl(db, identifier, body, kind):
    db.execute(text('BEGIN IMMEDIATE'))
    return submit_saved_etl(db, identifier, body, kind)


def submit_saved_etl(db, identifier, body, kind):
    record = require(db, identifier, 'etl')
    if kind == 'etl-run' and any(
        r.data['status'] in {'queued', 'running'} for r in records(db, kind, identifier)
    ):
        raise HTTPException(409, 'This ETL already has an active run')
    config = save_etl(db, record.parent_id, body.etl, record)
    target = body.nodeId if kind == 'etl-preview' else None
    snapshots = snapshot_inputs(db, record.parent_id, config['definition'], target)
    from studio.pipelines.inference import snapshot_models

    models = snapshot_models(db, record.parent_id, config['definition'], target)
    output = etl_output(db, record) if kind == 'etl-run' else None
    payload = insert(
        db,
        kind,
        {
            'configuration': deepcopy(config),
            'connectors': {},
            'datasets': snapshots,
            'models': models,
            'modelVersions': {key: value['runId'] for key, value in models.items()},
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
            snapshots[node_id] = snapshot
        else:
            validate_node(node)
    return snapshots


def etl_output(db, record):
    from studio.project_datasets import output_snapshot

    dataset_id = record.data.get('outputDatasetId')
    if not dataset_id:
        from studio.project_datasets import create_output

        dataset_id = create_output(db, record, 'etl')
    return output_snapshot(db, require(db, dataset_id, 'project-dataset').data)


def submit_test(db, identifier):
    record = require(db, identifier, 'connector')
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
    from studio.dataset_settings import DatasetSelection
    from studio.project_datasets import snapshot

    params = node['parameters']
    if set(params) - {'datasetId', 'readMode'} or not params.get('datasetId'):
        raise ValueError('Extract requires datasetId and optional readMode')
    selection = DatasetSelection(
        projectDatasetId=params['datasetId'], readMode=params.get('readMode', 'latest')
    )
    return selection.projectDatasetId, snapshot(db, project_id, selection)
