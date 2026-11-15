"""Project datasets own immutable versions produced by Datascripts and ETLs."""

from uuid import uuid4

from studio.connector_sql import validate_query
from studio.db import update
from studio.etl_schemas import FileExtract, SqlExtract
from studio.records import records, require


def validate_source(db, project_id, source):
    connector = require(db, source.get('connectorId'), 'connector')
    if connector.parent_id != project_id:
        raise ValueError('Connector belongs to another project')
    params = {key: value for key, value in source.items() if key != 'connectorId'}
    if connector.data['kind'] == 's3':
        FileExtract(**params)
    else:
        request = SqlExtract(**params)
        validate_query(
            request.query, connector.data['kind'], connector.data['configuration']
        )
    return connector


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
    jobs = []
    if record.data['origin'] == 'datascript':
        jobs = sorted(
            records(db, 'datascript-run', record.data['source']['datascriptId']),
            key=lambda r: r.data['createdAt'],
        )
    if record.data['origin'] == 'etl':
        jobs = sorted(
            records(db, 'etl-run', record.data['source']['etlId']),
            key=lambda r: r.data['createdAt'],
        )
    return {
        **record.data,
        'currentVersion': version_summary(require(db, current, 'dataset'))
        if current
        else None,
        'operation': {k: jobs[-1].data.get(k) for k in ['id', 'status', 'error']}
        if jobs
        else None,
    }


def version_summary(record):
    return {**record.data, 'preview': record.data.get('preview', [])[:5]}
