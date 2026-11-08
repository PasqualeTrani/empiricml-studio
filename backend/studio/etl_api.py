"""HTTP endpoints for project datasets, confined sources, connectors and ETLs."""

from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from studio.connector_catalog import connector_catalog
from studio.connector_secrets import public_connector
from studio.dataset_paths import dataset_path
from studio.db import session
from studio.etl_analysis import schema_snapshot
from studio.etl_catalog import etl_catalog
from studio.etl_execution import controlled_execute
from studio.etl_schemas import ConnectorInput, EtlDefinition, EtlInput, EtlSubmission
from studio.etls import public_job, save_connector, save_etl, submit_etl, submit_test
from studio.project_datasets import (
    DatasetInput,
    dataset_summary,
    refresh_dataset,
    save_dataset,
)
from studio.records import records, require
from studio.source_directories import browse

router = APIRouter(prefix='/api/v1')


@router.get('/connector-catalog')
def connectors_catalog():
    return connector_catalog()


@router.get('/etl-catalog')
def transformations_catalog():
    return etl_catalog()


@router.get('/projects/{identifier}/connectors')
def connectors(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [
            public_connector(record.data)
            for record in records(db, 'connector', identifier)
        ]


@router.post('/projects/{identifier}/connectors', status_code=201)
def create_connector(identifier: str, body: ConnectorInput):
    with session() as db:
        return save_connector(db, identifier, body)


@router.get('/connectors/{identifier}')
def connector_detail(identifier: str):
    with session() as db:
        return public_connector(require(db, identifier, 'connector').data)


@router.put('/connectors/{identifier}')
def edit_connector(identifier: str, body: ConnectorInput):
    with session() as db:
        record = require(db, identifier, 'connector')
        return save_connector(db, record.parent_id, body, record)


@router.post('/connectors/{identifier}/tests', status_code=202)
def test_connector(identifier: str):
    with session() as db:
        return submit_test(db, identifier)


@router.get('/source-directories')
def source_directories(path: str = '.'):
    return browse(path)


@router.get('/projects/{identifier}/datasets')
def project_datasets(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [
            dataset_summary(db, r) for r in records(db, 'project-dataset', identifier)
        ]


@router.post('/projects/{identifier}/datasets', status_code=201)
def create_dataset(identifier: str, body: DatasetInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        data = save_dataset(db, identifier, body)
        db.flush()
        refresh_dataset(db, data['id'])
        db.flush()
        return dataset_summary(db, require(db, data['id']))


@router.get('/project-datasets/{identifier}')
def project_dataset(identifier: str, protect: bool = False):
    with session() as db:
        from studio.retention import lease

        db.execute(text('BEGIN IMMEDIATE'))
        data = dataset_summary(db, require(db, identifier, 'project-dataset'))
        if protect and data['currentVersionId']:
            lease(db, [data['currentVersionId']])
        return data


@router.put('/project-datasets/{identifier}')
def edit_dataset(identifier: str, body: DatasetInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'project-dataset')
        return save_dataset(db, record.parent_id, body, record)


@router.post('/project-datasets/{identifier}/refreshes', status_code=202)
def refresh(identifier: str):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return public_job(refresh_dataset(db, identifier))


@router.get('/project-datasets/{identifier}/refreshes')
def refreshes(identifier: str):
    with session() as db:
        require(db, identifier, 'project-dataset')
        return [public_job(r.data) for r in records(db, 'dataset-refresh', identifier)]


@router.get('/project-datasets/{identifier}/versions')
def versions(identifier: str):
    with session() as db:
        require(db, identifier, 'project-dataset')
        return [r.data for r in records(db, 'dataset', identifier)]


@router.get('/projects/{identifier}/etls')
def etls(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [record.data for record in records(db, 'etl', identifier)]


@router.post('/projects/{identifier}/etls', status_code=201)
def create_etl(identifier: str, body: EtlInput):
    with session() as db:
        return save_etl(db, identifier, body)


@router.get('/etls/{identifier}')
def etl_detail(identifier: str):
    with session() as db:
        return require(db, identifier, 'etl').data


@router.put('/etls/{identifier}')
def edit_etl(identifier: str, body: EtlInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'etl')
        return save_etl(db, record.parent_id, body, record)


@router.post('/etls/{identifier}/schemas')
def etl_schemas(identifier: str, body: EtlDefinition):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'etl')
        snapshot = schema_snapshot(db, record.parent_id, body.model_dump())
    try:
        return controlled_execute(snapshot, 'etl-schemas')
    except TimeoutError as error:
        raise HTTPException(504, str(error)) from None
    finally:
        with session() as db:
            db.delete(require(db, snapshot['leaseId'], 'snapshot-lease'))


@router.post('/etls/{identifier}/previews', status_code=202)
def preview_etl(identifier: str, body: EtlSubmission):
    if not body.nodeId:
        raise ValueError('nodeId: select a node to preview')
    with session() as db:
        return submit_etl(db, identifier, body, 'etl-preview')


@router.get('/etls/{identifier}/runs')
def etl_runs(identifier: str):
    with session() as db:
        require(db, identifier, 'etl')
        return sorted(
            [public_job(record.data) for record in records(db, 'etl-run', identifier)],
            key=lambda job: job['createdAt'],
        )


@router.post('/etls/{identifier}/runs', status_code=202)
def run_etl(identifier: str, body: EtlSubmission):
    with session() as db:
        return submit_etl(db, identifier, body, 'etl-run')


@router.get('/datasets/{identifier}/download')
def download(identifier: str):
    with session() as db:
        dataset = require(db, identifier, 'dataset').data
        return FileResponse(
            dataset_path(dataset),
            filename=Path(dataset['name']).stem + '.parquet',
            media_type='application/vnd.apache.parquet',
        )


class CustomCodeInput(BaseModel):
    code: str = Field(max_length=65536)
    inputs: list[dict[str, str]] = Field(max_length=200)


@router.post('/etl-code/validate')
def validate_custom_code(body: CustomCodeInput):
    from studio.custom_code import inspect_code

    return inspect_code(body.code, body.inputs)


@router.post('/etl-code/format')
def format_custom_code(body: CustomCodeInput):
    from studio.custom_code import inspect_code

    return inspect_code(body.code, body.inputs, formatting=True)
