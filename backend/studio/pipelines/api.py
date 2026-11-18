"""Pipeline HTTP routes with serialized writes and revision checks."""

from fastapi import APIRouter, Response
from sqlalchemy import text
from studio.dataset_settings import DatasetSelection
from studio.db import insert, session
from studio.pipelines.contracts import PipelineDefinition
from studio.pipelines.storage import runs, save, submit, summary
from studio.project_datasets import snapshot
from studio.records import records, require
from studio.schemas import DraftInput

router = APIRouter(prefix='/api/v1')


@router.get('/projects/{identifier}/pipelines')
def collection(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [summary(db, r) for r in records(db, 'trained-pipeline', identifier)]


@router.post('/projects/{identifier}/pipelines', status_code=201)
def create(identifier: str, body: PipelineDefinition):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return save(db, identifier, body)


@router.get('/pipelines/{identifier}')
def detail(identifier: str):
    with session() as db:
        return summary(db, require(db, identifier, 'trained-pipeline'))


@router.put('/pipelines/{identifier}')
def edit(identifier: str, body: PipelineDefinition | DraftInput):
    if isinstance(body, DraftInput):
        from studio.api import edit_pipeline

        return edit_pipeline(identifier, body)
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'trained-pipeline')
        return save(db, record.parent_id, body, identifier)


@router.delete('/pipelines/{identifier}', status_code=204)
def delete(identifier: str):
    from studio.deletion import delete_record

    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        require(db, identifier, 'trained-pipeline')
        delete_record(db, identifier)
    return Response(status_code=204)


@router.get('/pipelines/{identifier}/runs')
def history(identifier: str):
    with session() as db:
        require(db, identifier, 'trained-pipeline')
        return [r.data for r in runs(db, identifier)]


@router.post('/pipelines/{identifier}/runs', status_code=202)
def launch(identifier: str):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return submit(db, require(db, identifier, 'trained-pipeline'))


@router.post('/projects/{identifier}/pipeline-previews', status_code=202)
def preview(identifier: str, body: PipelineDefinition):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        require(db, identifier, 'project')
        selected = snapshot(
            db, identifier, DatasetSelection(projectDatasetId=body.projectDatasetId)
        )
        return insert(
            db,
            'pipeline-preview',
            {
                **body.model_dump(exclude={'launch', 'revision'}),
                'snapshotId': selected['id'],
                'status': 'queued',
                'error': None,
                'result': None,
            },
            identifier,
        )


@router.get('/pipelines/{identifier}/schedule-events')
def events(identifier: str):
    with session() as db:
        require(db, identifier, 'trained-pipeline')
        return [r.data for r in records(db, 'schedule-event', identifier)]
