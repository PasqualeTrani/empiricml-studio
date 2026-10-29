"""Dedicated Knowledge endpoints; bodies never enter workspace polling."""

from fastapi import APIRouter, UploadFile
from studio import knowledge, notebook_jobs
from studio.db import session
from studio.etl_schemas import EtlDefinition
from studio.knowledge_schemas import (
    DiagramInput,
    DiagramUpdate,
    DocumentInput,
    DocumentUpdate,
)
from studio.markdown_upload import MAX_MARKDOWN_BYTES, markdown_document
from studio.notebook_schemas import ChartSubmission, NotebookPreview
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


@router.post('/diagrams/{identifier}/schemas', status_code=202)
def notebook_schemas(identifier: str, body: EtlDefinition):
    with session() as db:
        return notebook_jobs.submit(db, identifier, body, 'notebook-schemas')


@router.post('/diagrams/{identifier}/previews', status_code=202)
def notebook_preview(identifier: str, body: NotebookPreview):
    with session() as db:
        return notebook_jobs.submit(db, identifier, body, 'notebook-preview')


@router.post('/diagrams/{identifier}/charts', status_code=202)
def notebook_chart(identifier: str, body: ChartSubmission):
    with session() as db:
        return notebook_jobs.submit(db, identifier, body, 'notebook-run')


@router.get('/diagrams/{identifier}/charts/{asset_id}')
def notebook_asset(identifier: str, asset_id: str):
    with session() as db:
        return notebook_jobs.asset(db, identifier, asset_id)


@router.post('/diagrams/{identifier}/copies', status_code=201)
def notebook_copy(identifier: str, body: DiagramInput):
    with session() as db:
        return notebook_jobs.copy_notebook(db, identifier, body)
