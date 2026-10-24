"""HTTP endpoints for project-owned connectors, source files and ETL definitions."""

from pathlib import Path

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse
from studio.connector_catalog import connector_catalog
from studio.connector_secrets import public_connector
from studio.dataset_paths import dataset_path
from studio.db import session
from studio.etl_catalog import etl_catalog
from studio.etl_schemas import ConnectorInput, EtlInput, EtlSubmission
from studio.etls import public_job, save_connector, save_etl, submit_etl, submit_test
from studio.records import records, require
from studio.source_files import upload_source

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


@router.get('/projects/{identifier}/source-files')
def source_files(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [record.data for record in records(db, 'source-file', identifier)]


@router.post('/projects/{identifier}/source-files', status_code=201)
async def create_source_file(identifier: str, file: UploadFile = File(...)):
    with session() as db:
        return await upload_source(db, identifier, file)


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
        record = require(db, identifier, 'etl')
        return save_etl(db, record.parent_id, body, record)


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
