"""Integrated dataset creation, producer runs and immutable read selections."""

from fastapi import APIRouter, HTTPException
from pydantic import Field
from sqlalchemy import text
from studio.datascripts import storage
from studio.dataset_settings import DatasetSelection, DatasetSettings
from studio.db import session, update
from studio.etl_schemas import EtlInput, EtlSubmission
from studio.etls import public_job, submit_saved_etl
from studio.project_datasets import configure, dataset_summary, preview, snapshot
from studio.records import records, require

router = APIRouter(prefix='/api/v1')


class DatasetUpdate(DatasetSettings):
    revision: int
    name: str = Field(min_length=3, max_length=200)
    description: str = ''


@router.post('/projects/{identifier}/datasets', status_code=201)
def create(identifier: str, body: storage.DatascriptInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        producer = storage.save(db, identifier, body)
        return {
            'dataset': dataset_summary(db, require(db, producer['outputDatasetId'])),
            'producer': producer,
        }


@router.put('/project-datasets/{identifier}')
def save(identifier: str, body: DatasetUpdate):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'project-dataset')
        if body.revision != record.data.get('revision', 1):
            raise HTTPException(409, 'Dataset revision conflict; reload before editing')
        configure(
            db, record, body.model_dump(exclude={'revision', 'name', 'description'})
        )
        update(record, name=body.name, description=body.description)
        return dataset_summary(db, record)


def submit_producer(db, dataset):
    if dataset.data['origin'] == 'independent':
        raise ValueError('Independent datasets cannot generate data without a producer')
    source = dataset.data['source']
    if dataset.data['origin'] == 'datascript':
        producer = require(db, source['datascriptId'], 'datascript')
        return public_job(storage.submit(db, producer.id, producer.data['revision']))
    producer = require(db, source['etlId'], 'etl')
    config = {k: producer.data[k] for k in ('name', 'description', 'definition')}
    return submit_saved_etl(
        db, producer.id, EtlSubmission(etl=EtlInput(**config)), 'etl-run'
    )


@router.post('/project-datasets/{identifier}/runs', status_code=202)
def run(identifier: str):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return submit_producer(db, require(db, identifier, 'project-dataset'))


@router.get('/project-datasets/{identifier}/tree')
def tree(identifier: str):
    with session() as db:
        record = require(db, identifier, 'project-dataset')
        from studio.dataset_generations import partitions

        return partitions(record.data)


@router.get('/project-datasets/{identifier}/preview')
def dataset_preview(identifier: str, versionId: str | None = None):
    with session() as db:
        return preview(db, require(db, identifier, 'project-dataset'), versionId)


@router.post('/projects/{identifier}/dataset-snapshots')
def select(identifier: str, body: DatasetSelection):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return snapshot(db, identifier, body)


@router.get('/project-datasets/{identifier}/schedule-events')
def events(identifier: str):
    with session() as db:
        require(db, identifier, 'project-dataset')
        return [r.data for r in records(db, 'schedule-event', identifier)]


@router.post('/dataset-schedule')
def schedule(body: DatasetSettings):
    from studio.dataset_settings import next_run

    return {'nextRunAt': next_run(body.cron) if body.cron else None}
