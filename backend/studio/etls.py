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

ETL_JOBS = {'etl-run', 'etl-preview', 'connector-test'}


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
        connector_id = node.parameters.get('connectorId')
        if connector_id:
            record = require(db, connector_id, 'connector')
            if record.parent_id != project_id:
                raise ValueError(
                    f'Node {node.id}: connector belongs to another project'
                )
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
    return {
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
        if key not in {'connectors', 'configuration'}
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
    definition = config['definition']
    target = body.nodeId if kind == 'etl-preview' else None
    order, incoming, disconnected = graph_order(definition, target)
    if not target and disconnected:
        raise ValueError(f'edges: disconnected nodes: {", ".join(disconnected)}')
    nodes = {node['id']: node for node in definition['nodes']}
    snapshots = {}
    for node_id in order:
        node = nodes[node_id]
        node_inputs(node, incoming[node_id])
        if node['operation'] == 'extract':
            connector_id = node['parameters'].get('connectorId')
            if not connector_id:
                raise ValueError(f'Node {node_id}: connectorId: select a connector')
            connector = require(db, connector_id, 'connector')
            if connector.parent_id != record.parent_id:
                raise ValueError('Connector belongs to another project')
            validate_node(node, connector.data)
            snapshots[connector_id] = deepcopy(connector.data)
        else:
            validate_node(node)
    payload = insert(
        db,
        kind,
        {
            'configuration': deepcopy(config),
            'connectors': snapshots,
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
