"""Notebook metadata, import/export and project environment API."""

from fastapi import APIRouter, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from studio import project_environments as environments
from studio import python_notebooks as notebooks
from studio.db import session
from studio.records import require

router = APIRouter(prefix='/api/v1')


class NotebookInput(BaseModel):
    title: str = Field(
        default='Nuovo notebook',
        min_length=1,
        max_length=240,
        pattern=r'^[^/\\\x00-\x1f]+$',
    )
    document: dict | None = None


class NotebookUpdate(BaseModel):
    revision: int = Field(ge=1)
    title: str | None = Field(
        default=None, min_length=1, max_length=240, pattern=r'^[^/\\\x00-\x1f]+$'
    )
    document: dict | None = None


class PackageInput(BaseModel):
    name: str
    version: str | None = None


class EnvironmentDecision(BaseModel):
    operationId: str
    accept: bool


@router.get('/projects/{project_id}/python-notebooks')
def collection(project_id: str):
    with session() as db:
        return notebooks.collection(db, project_id)


@router.post('/projects/{project_id}/python-notebooks', status_code=201)
def create(project_id: str, body: NotebookInput):
    with session() as db:
        return notebooks.create(db, project_id, body.title, body.document)


@router.get('/python-notebooks/{identifier}')
def detail(identifier: str):
    with session() as db:
        return notebooks.summary(require(db, identifier, notebooks.KIND))


@router.put('/python-notebooks/{identifier}')
def save(identifier: str, body: NotebookUpdate):
    with session() as db:
        return notebooks.save(
            db,
            identifier,
            body.revision,
            body.model_dump(exclude={'revision'}, exclude_none=True),
        )


@router.get('/python-notebooks/{identifier}/export')
def export(identifier: str):
    with session() as db:
        record = require(db, identifier, notebooks.KIND)
        return FileResponse(
            notebooks.content_path(record),
            media_type='application/x-ipynb+json',
            filename=f'{record.data["title"]}.ipynb',
        )


@router.post('/python-notebooks/{identifier}/copies', status_code=201)
def copy(identifier: str, body: NotebookInput | None = None):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, notebooks.KIND)
        if body is None:
            from studio.resource_copies import copy_name

            body = NotebookInput(title=copy_name(db, record, 'title', 240))
        return notebooks.create(
            db,
            record.parent_id,
            body.title,
            body.document if body.document is not None else notebooks.read(record),
        )


@router.post('/projects/{project_id}/python-notebooks/upload', status_code=201)
async def upload(project_id: str, file: UploadFile):
    import json

    try:
        if not file.filename or not file.filename.lower().endswith('.ipynb'):
            raise ValueError('Select an .ipynb file')
        raw = await file.read(notebooks.MAX_BYTES + 1)
        if len(raw) > notebooks.MAX_BYTES:
            raise ValueError('Notebook exceeds the 16 MiB document/output budget')
        document = notebooks.validate_document(json.loads(raw.decode('utf-8')))
        # Imports never acquire trust from another installation.
        for cell in document.get('cells', []):
            cell.get('metadata', {}).pop('trusted', None)
        with session() as db:
            return notebooks.create(
                db, project_id, file.filename[:-6][:240] or 'Notebook', document
            )
    finally:
        await file.close()


@router.get('/projects/{project_id}/python-environment')
def environment(project_id: str):
    with session() as db:
        return environments.environment(db, project_id).data


@router.post('/projects/{project_id}/python-environment/packages', status_code=202)
def install(project_id: str, body: PackageInput):
    with session() as db:
        return environments.request_operation(
            db, project_id, 'install', body.model_dump()
        )


@router.post('/projects/{project_id}/python-environment/reset', status_code=202)
def reset(project_id: str):
    with session() as db:
        return environments.request_operation(db, project_id, 'reset')


@router.post('/projects/{project_id}/python-environment/decision')
def decide(project_id: str, body: EnvironmentDecision):
    with session() as db:
        return environments.decide(db, project_id, body.operationId, body.accept)


@router.post('/python-notebooks/{identifier}/launch')
def launch(identifier: str, request: Request):
    from studio.notebook_access import grant

    with session() as db:
        return grant(request, require(db, identifier, notebooks.KIND))


@router.delete('/python-notebooks/{identifier}', status_code=204)
def delete(identifier: str):
    with session() as db:
        notebooks.delete(db, identifier)
