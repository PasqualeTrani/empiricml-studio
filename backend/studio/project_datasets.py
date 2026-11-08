"""Project datasets own immutable versions and manual refresh snapshots."""

from copy import deepcopy
from uuid import uuid4

from fastapi import HTTPException
from pydantic import Field
from studio.browser_inputs import browser_connector, validate_browser_source
from studio.connector_sql import validate_query
from studio.db import insert, update
from studio.etl_schemas import FileExtract, SqlExtract
from studio.records import records, require
from studio.schemas import ProjectInput


class DatasetInput(ProjectInput):
    source: dict = Field(default_factory=dict)


def active_refresh(db, identifier):
    return any(
        r.data['status'] in {'queued', 'running'}
        for r in records(db, 'dataset-refresh', identifier)
    )


def validate_source(db, project_id, source):
    connector = require(db, source.get('connectorId'), 'connector')
    if connector.parent_id != project_id:
        raise ValueError('Connector belongs to another project')
    params = {key: value for key, value in source.items() if key != 'connectorId'}
    if connector.data['kind'] in {'local', 's3'}:
        FileExtract(**params)
        if browser_connector(connector.data):
            validate_browser_source(connector.data, source)
    else:
        request = SqlExtract(**params)
        validate_query(
            request.query, connector.data['kind'], connector.data['configuration']
        )
    return connector


def save_dataset(db, project_id, body, existing=None):
    require(db, project_id, 'project')
    if (
        existing
        and body.source != existing.data['source']
        and active_refresh(db, existing.id)
    ):
        raise HTTPException(409, 'Dataset has an active refresh')
    if existing and existing.data['origin'] in {'etl', 'prediction'}:
        if body.source != existing.data['source']:
            raise ValueError('ETL dataset source is immutable')
    else:
        validate_source(db, project_id, body.source)
    values = {**body.model_dump(), 'projectId': project_id}
    if existing:
        from studio.deployments import protect_logic

        protect_logic(db, existing, values)
        update(existing, **values)
        return existing.data
    return insert(
        db,
        'project-dataset',
        {
            **values,
            'origin': 'connector',
            'currentVersionId': None,
            'versioningEnabled': True,
        },
        project_id,
    )


def refresh_dataset(db, identifier, local_input=None):
    dataset = require(db, identifier, 'project-dataset')
    if dataset.data['origin'] != 'connector':
        raise ValueError('Run the owning ETL to update this dataset')
    if active_refresh(db, identifier):
        raise HTTPException(409, 'Dataset has an active refresh')
    source = dataset.data['source']
    connector = validate_source(db, dataset.parent_id, source)
    if browser_connector(connector.data) != bool(local_input):
        raise ValueError(
            'Select and send the local file from your computer to refresh this Dataset'
        )
    return insert(
        db,
        'dataset-refresh',
        {
            'name': dataset.data['name'],
            'projectId': dataset.parent_id,
            'configuration': deepcopy(dataset.data),
            'localInput': local_input,
            'connectors': {connector.id: deepcopy(connector.data)},
            'output': output_snapshot(db, dataset.data),
            'status': 'queued',
            'error': None,
            'result': None,
        },
        identifier,
    )


def output_snapshot(db, dataset):
    from studio.etls import filename

    project = require(db, dataset['projectId'], 'project').data
    project_key = (
        project.get('storageKey')
        or filename(project['name']).removesuffix('-data.parquet') + '-' + project['id']
    )
    dataset_key = (
        dataset.get('storageKey')
        or filename(dataset['name']).removesuffix('-data.parquet') + '-' + dataset['id']
    )
    if not project.get('storageKey'):
        update(require(db, project['id']), storageKey=project_key)
    update(require(db, dataset['id']), storageKey=dataset_key)
    version_id = uuid4().hex
    return {
        'projectDatasetId': dataset['id'],
        'versionId': version_id,
        'path': f'projects/{project_key}/datasets/{dataset_key}/versions/{version_id}/{filename(dataset["name"])}',
    }


def dataset_summary(db, record):
    current = record.data.get('currentVersionId')
    jobs = sorted(
        records(db, 'dataset-refresh', record.id), key=lambda r: r.data['createdAt']
    )
    if record.data['origin'] == 'etl':
        jobs = sorted(
            records(db, 'etl-run', record.data['source']['etlId']),
            key=lambda r: r.data['createdAt'],
        )
    if record.data['origin'] == 'prediction':
        jobs = sorted(
            records(db, 'deployment-inference', record.data['source']['deploymentId']),
            key=lambda r: r.data['createdAt'],
        )
    return {
        **record.data,
        'currentVersion': require(db, current, 'dataset').data if current else None,
        'operation': {k: jobs[-1].data.get(k) for k in ['id', 'status', 'error']}
        if jobs
        else None,
    }
