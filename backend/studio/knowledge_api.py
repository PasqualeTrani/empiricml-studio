"""Dedicated Knowledge endpoints; bodies never enter workspace polling."""

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import FileResponse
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
from studio.notebook_schemas import (
    ChartConfiguration,
    ChartSubmission,
    NotebookPreview,
    NotebookQuery,
)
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
def notebook_asset(identifier: str, asset_id: str, summary: bool = False):
    with session() as db:
        resource = notebook_jobs.asset(db, identifier, asset_id)
        if summary and resource.get('formatVersion') == 2:
            return {
                **{
                    key: value
                    for key, value in resource.items()
                    if key not in {'definition', 'inputVersions', 'chart'}
                },
                'chart': {key: resource['chart'][key] for key in ['kind', 'title']},
            }
        return resource


@router.post('/diagrams/{identifier}/copies', status_code=201)
def notebook_copy(identifier: str, body: DiagramInput):
    with session() as db:
        return notebook_jobs.copy_notebook(db, identifier, body)


@router.get('/diagrams/{identifier}/charts/{asset_id}/image')
def notebook_image(identifier: str, asset_id: str):
    from studio.notebook_storage import asset_path

    with session() as db:
        resource = notebook_jobs.asset(db, identifier, asset_id)
        if resource.get('formatVersion') != 2 or resource['snapshot']['type'] != 'png':
            raise HTTPException(404, 'PNG unavailable')
        return FileResponse(
            asset_path(resource['snapshot']),
            media_type='image/png',
            headers={'Cache-Control': 'private, max-age=31536000, immutable'},
        )


@router.post('/diagrams/{identifier}/charts/{asset_id}/queries', status_code=202)
def notebook_query(identifier: str, asset_id: str, body: NotebookQuery):
    with session() as db:
        return notebook_jobs.submit_query(db, identifier, asset_id, body)


@router.delete('/diagrams/{identifier}/queries/{query_id}', status_code=204)
def cancel_notebook_query(identifier: str, query_id: str):
    with session() as db:
        notebook_jobs.cancel_query(db, identifier, query_id)


@router.post('/diagrams/{identifier}/charts/{asset_id}/views', status_code=202)
def notebook_view(identifier: str, asset_id: str, body: ChartConfiguration):
    with session() as db:
        return notebook_jobs.create_view(db, identifier, asset_id, body)


@router.get('/diagrams/{identifier}/queries/{query_id}/cell')
def notebook_cell(identifier: str, query_id: str):
    from studio.notebook_cache import cache_path, read_result

    with session() as db:
        require(db, identifier, 'diagram')
        job = require(db, query_id, 'notebook-query')
        if (
            job.parent_id != identifier
            or job.data.get('query', {}).get('mode') != 'cell'
        ):
            raise HTTPException(404, 'Cell query unavailable')
        if job.data['status'] != 'completed' or not read_result(job.data):
            raise HTTPException(410, 'Cell query incomplete or expired')
        path = cache_path(identifier, job.data['cacheKey']).with_suffix('.cell')
        if not path.is_file():
            raise HTTPException(410, 'Cell content expired')
        return FileResponse(
            path, media_type='text/plain; charset=utf-8', filename='cell.txt'
        )
