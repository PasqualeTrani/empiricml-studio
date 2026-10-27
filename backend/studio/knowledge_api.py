"""Dedicated Knowledge endpoints; bodies never enter workspace polling."""

from fastapi import APIRouter, UploadFile
from studio import knowledge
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
