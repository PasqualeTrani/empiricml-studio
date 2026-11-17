"""Dedicated Knowledge endpoints; bodies never enter workspace polling."""

from fastapi import APIRouter, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import text
from studio import diagram_images, knowledge
from studio.db import session
from studio.knowledge_schemas import (
    DiagramInput,
    DiagramUpdate,
    DocumentInput,
    DocumentUpdate,
)
from studio.markdown_upload import MAX_MARKDOWN_BYTES, markdown_document
from studio.records import require

router = APIRouter(prefix='/api/v1')


@router.get('/projects/{project_id}/documents')
def documents(project_id: str):
    with session() as db:
        return knowledge.collection(db, project_id, 'document')


@router.post('/projects/{project_id}/documents', status_code=201)
def create_document(project_id: str, body: DocumentInput):
    with session() as db:
        return knowledge.create(db, project_id, 'document', body)


@router.get('/documents/{identifier}')
def document(identifier: str):
    with session() as db:
        return require(db, identifier, 'document').data


@router.put('/documents/{identifier}')
def save_document(identifier: str, body: DocumentUpdate):
    with session() as db:
        return knowledge.save(db, identifier, 'document', body)


@router.get('/projects/{project_id}/diagrams')
def diagrams(project_id: str):
    with session() as db:
        return knowledge.collection(db, project_id, 'diagram')


@router.post('/projects/{project_id}/diagrams', status_code=201)
def create_diagram(project_id: str, body: DiagramInput):
    with session() as db:
        return knowledge.create(db, project_id, 'diagram', body)


@router.get('/diagrams/{identifier}')
def diagram(identifier: str):
    with session() as db:
        return require(db, identifier, 'diagram').data


@router.put('/diagrams/{identifier}')
def save_diagram(identifier: str, body: DiagramUpdate):
    with session() as db:
        return knowledge.save(db, identifier, 'diagram', body)


@router.post('/projects/{project_id}/documents/upload', status_code=201)
async def upload_document(project_id: str, file: UploadFile):
    try:
        body = markdown_document(file.filename, await file.read(MAX_MARKDOWN_BYTES + 1))
        with session() as db:
            return knowledge.create(db, project_id, 'document', body)
    finally:
        await file.close()


@router.post('/diagrams/{identifier}/images', status_code=201)
async def upload_image(identifier: str, file: UploadFile):
    try:
        content = await file.read(diagram_images.MAX_BYTES + 1)
        with session() as db:
            db.execute(text('BEGIN IMMEDIATE'))
            return diagram_images.upload(db, identifier, file.filename, content)
    finally:
        await file.close()


@router.get('/diagrams/{identifier}/images/{asset_id}')
def image(identifier: str, asset_id: str):
    with session() as db:
        resource = diagram_images.asset(db, identifier, asset_id)
        return FileResponse(
            diagram_images.asset_path(identifier, asset_id),
            media_type=resource['mediaType'],
            headers={'Cache-Control': 'private, max-age=31536000, immutable'},
        )


@router.post('/diagrams/{identifier}/copies', status_code=201)
def copy_diagram(identifier: str, body: DiagramInput | None = None):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        if body is None:
            from studio.resource_copies import copy_name

            original = require(db, identifier, 'diagram')
            body = DiagramInput(
                title=copy_name(db, original, 'title'),
                definition=original.data['definition'],
            )
        return diagram_images.copy_diagram(db, identifier, body)


@router.post('/documents/{identifier}/copies', status_code=201)
def copy_document(identifier: str):
    from studio.resource_copies import copy_name

    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        original = require(db, identifier, 'document')
        return knowledge.create(
            db,
            original.parent_id,
            'document',
            DocumentInput(
                title=copy_name(db, original, 'title'),
                markdown=original.data['markdown'],
            ),
        )
