"""Dedicated dashboard endpoints; workspace polling contains no definitions."""

from fastapi import APIRouter, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import text
from studio import diagram_images
from studio.dashboard import storage
from studio.dashboard.schemas import Batch, Copy, Create, FilterValues, Publish, Save
from studio.db import now, session
from studio.records import require

router = APIRouter(prefix='/api/v1')


@router.get('/projects/{project_id}/dashboards')
def collection(project_id: str):
    with session() as db:
        return storage.collection(db, project_id)


@router.get('/projects/{project_id}/dashboard-sources')
def sources(project_id: str):
    with session() as db:
        db.execute(text('BEGIN'))
        return storage.sources(db, project_id)


@router.post('/projects/{project_id}/dashboard-sources')
def selected_sources(project_id: str, body: dict[str, str]):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return storage.sources(db, project_id, body)


@router.post('/projects/{project_id}/dashboards', status_code=201)
def create(project_id: str, body: Create):
    with session() as db:
        return storage.create(db, project_id, body)


@router.get('/dashboards/{identifier}')
def detail(identifier: str):
    with session() as db:
        return storage.public(require(db, identifier, 'dashboard').data)


@router.put('/dashboards/{identifier}')
def save(identifier: str, body: Save):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'dashboard')
        storage.validate(db, identifier, body.draft)
        return storage.public(
            storage.mutation(
                db,
                record,
                body,
                {
                    'title': body.title,
                    'description': body.description,
                    'draft': body.draft.model_dump(),
                },
            )
        )


async def compute(request, payload):
    try:
        return await request.app.state.dashboard_queries.run(
            payload, request.is_disconnected
        )
    except TimeoutError as error:
        raise HTTPException(408, str(error)) from None
    except RuntimeError as error:
        raise HTTPException(503, str(error)) from None


@router.post('/dashboards/{identifier}/publish')
async def publish(identifier: str, body: Publish, request: Request):
    with session() as db:
        record = require(db, identifier, 'dashboard')
        if record.data.get('lastMutation') == body.model_dump():
            return storage.public(record.data)
        if record.data['revision'] != body.revision:
            raise HTTPException(409, 'Dashboard revision conflict')
        from studio.dashboard.schemas import Definition

        definition = Definition(**record.data['draft'])
        inputs = storage.validate(db, identifier, definition, publish=True)
    for page in definition.pages:
        batch = Batch(
            definition=definition,
            pageId=page.id,
            versions={key: value['version'] for key, value in inputs.items()},
            validateOnly=True,
        )
        results = await compute(request, {**batch.model_dump(), 'sources': inputs})
        errors = {
            key: value['error'] for key, value in results.items() if 'error' in value
        }
        if errors:
            raise HTTPException(422, errors)
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'dashboard')
        if storage.validate(db, identifier, definition, publish=True) != inputs:
            raise HTTPException(
                409, 'Dataset versions changed during publication; retry'
            )
        return storage.public(
            storage.mutation(
                db,
                record,
                body,
                {'published': definition.model_dump(), 'publishedAt': now()},
            )
        )


@router.post('/dashboards/{identifier}/copies', status_code=201)
def duplicate(identifier: str, body: Copy | None = None):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        if body is None:
            from studio.resource_copies import copy_name

            original = require(db, identifier, 'dashboard')
            body = Copy(
                title=copy_name(db, original, 'title'),
                definition=original.data['draft'],
                description=original.data.get('description', ''),
            )
        return storage.duplicate(db, identifier, body)


@router.post('/dashboards/{identifier}/query')
async def query(identifier: str, body: Batch, request: Request):
    with session() as db:
        record = require(db, identifier, 'dashboard')
        inputs = storage.snapshot(db, record.parent_id, body.definition, body.versions)
        page = next((p for p in body.definition.pages if p.id == body.pageId), None)
        if page is None or (
            body.detailId and body.detailId not in {i.id for i in page.items}
        ):
            raise ValueError('Page or element unavailable')
        if any(f.datasetId not in body.definition.datasetIds for f in body.filters):
            raise ValueError('Filter dataset is not enabled')
        items = {i.id: i for i in page.items}
        for selection in body.selections:
            origin = items.get(selection.sourceId)
            if (
                not origin
                or origin.kind == 'correlation'
                or origin.datasetId != selection.filter.datasetId
            ):
                raise ValueError('Invalid analytical selection')
    return await compute(request, {**body.model_dump(), 'sources': inputs})


@router.post('/dashboards/{identifier}/filter-values')
async def filter_values(identifier: str, body: FilterValues, request: Request):
    with session() as db:
        record = require(db, identifier, 'dashboard')
        inputs = storage.snapshot(db, record.parent_id, body.definition, body.versions)
        page = next((p for p in body.definition.pages if p.id == body.pageId), None)
        item = (
            next((i for i in page.items if i.id == body.itemId), None) if page else None
        )
        if (
            not item
            or item.kind != 'filter'
            or not item.filter
            or not item.filter.column
        ):
            raise ValueError('Filter element unavailable or not configured')
        if item.datasetId not in inputs:
            raise ValueError('Filter dataset unavailable')
    return await compute(
        request, {**body.model_dump(), 'sources': inputs, 'operation': 'filter-values'}
    )


@router.post('/dashboards/{identifier}/images', status_code=201)
async def upload_image(identifier: str, file: UploadFile):
    try:
        decoded = diagram_images.decode(
            file.filename, await file.read(diagram_images.MAX_BYTES + 1)
        )
        with session() as db:
            db.execute(text('BEGIN IMMEDIATE'))
            require(db, identifier, 'dashboard')
            return diagram_images.persist(db, identifier, decoded)
    finally:
        await file.close()


@router.get('/dashboards/{identifier}/images/{asset_id}')
def image(identifier: str, asset_id: str):
    with session() as db:
        storage.asset(db, identifier, asset_id)
        return FileResponse(
            diagram_images.asset_path(identifier, asset_id),
            media_type='image/png',
            headers={'Cache-Control': 'private, max-age=31536000, immutable'},
        )
