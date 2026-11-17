"""Dashboard ownership, snapshots, revision checks and image lifecycle."""

from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import update as sql_update
from studio.dashboard.images import asset
from studio.dashboard.images import duplicate as duplicate
from studio.dashboard.schemas import Definition
from studio.dataset_paths import dataset_path
from studio.db import Record, insert, now
from studio.records import records, require


def sources(db, project_id, modes=None):
    require(db, project_id, 'project')
    result = []
    for record in records(db, 'project-dataset', project_id):
        current = record.data.get('currentVersionId')
        if current:
            from studio.dataset_settings import DatasetSelection
            from studio.project_datasets import snapshot as select_snapshot

            selected = select_snapshot(
                db,
                project_id,
                DatasetSelection(
                    projectDatasetId=record.id,
                    readMode=(modes or {}).get(record.id, 'latest'),
                ),
            )
            version = require(db, selected['id'], 'dataset')
            current = version.id
            result.append(
                {
                    'id': record.id,
                    'name': record.data['name'],
                    'versionId': current,
                    'columns': version.data['columns'],
                    'rows': version.data['rows'],
                }
            )
    return result


def snapshot(db, project_id, definition, versions=None):
    result = {}
    for identifier in definition.datasetIds:
        dataset = require(db, identifier, 'project-dataset')
        if dataset.parent_id != project_id:
            raise ValueError('Dataset belongs to another project')
        from studio.dataset_settings import DatasetSelection
        from studio.project_datasets import snapshot as select_snapshot

        selected = (
            select_snapshot(
                db,
                project_id,
                DatasetSelection(
                    projectDatasetId=identifier,
                    readMode=definition.readModes.get(identifier, 'latest'),
                ),
            )
            if versions is None
            else None
        )
        version_id = (
            (versions or {}).get(identifier) if versions is not None else selected['id']
        )
        if not version_id:
            raise ValueError('Each enabled dataset requires an available version')
        version = require(db, version_id, 'dataset')
        if version.parent_id != identifier:
            raise ValueError('Version does not belong to the enabled dataset')
        result[identifier] = {
            'version': version.id,
            'path': str(dataset_path(version.data)),
        }
    if versions is not None and set(versions) != set(definition.datasetIds):
        raise ValueError('Version map must match the enabled datasets')
    return result


def validate(db, identifier, definition, publish=False):
    dashboard = require(db, identifier, 'dashboard')
    version_map = snapshot(db, dashboard.parent_id, definition)
    for page in definition.pages:
        for item in page.items:
            if item.assetId:
                asset(db, identifier, item.assetId)
            if publish:
                validate_complete(item)
    return version_map


def collection(db, project_id):
    require(db, project_id, 'project')
    fields = (
        'id',
        'title',
        'projectId',
        'revision',
        'createdAt',
        'updatedAt',
        'publishedAt',
    )
    return [
        {
            **{key: r.data.get(key) for key in fields},
            'description': r.data.get('description', ''),
            'datasetIds': r.data['draft']['datasetIds'],
            'pageCount': len(r.data['draft']['pages']),
        }
        for r in records(db, 'dashboard', project_id)
    ]


def create(db, project_id, body):
    definition = Definition(
        datasetIds=body.datasetIds, pages=[{'id': uuid4().hex, 'title': 'Pagina 1'}]
    )
    snapshot(db, project_id, definition)
    return insert(
        db,
        'dashboard',
        {
            'projectId': project_id,
            'title': body.title,
            'description': body.description,
            'revision': 1,
            'draft': definition.model_dump(),
            'published': None,
            'publishedAt': None,
        },
        project_id,
    )


def mutation(db, record, body, values):
    request = body.model_dump()
    if record.data.get('lastMutation') == request:
        return record.data
    data = {
        **record.data,
        **values,
        'revision': body.revision + 1,
        'updatedAt': now(),
        'lastMutation': request,
    }
    changed = db.execute(
        sql_update(Record)
        .where(
            Record.id == record.id,
            Record.data['revision'].as_integer() == body.revision,
        )
        .values(data=data)
        .execution_options(synchronize_session=False)
    )
    if changed.rowcount != 1:
        raise HTTPException(
            409, 'Dashboard revision conflict; local changes have been preserved'
        )
    return data


def public(data):
    return {
        'description': '',
        **{key: value for key, value in data.items() if key != 'lastMutation'},
    }


def protect(db, children):
    deleting = {record.id for record in children}
    for dashboard in records(db, 'dashboard'):
        if dashboard.id in deleting:
            continue
        for definition in (dashboard.data['draft'], dashboard.data.get('published')):
            if definition and set(definition['datasetIds']) & deleting:
                raise HTTPException(
                    409, 'Dataset is referenced by a dashboard draft or publication'
                )


def validate_complete(item):
    if item.kind == 'image' and not item.assetId:
        raise ValueError('Configure every image before publishing')
    if item.kind not in {'text', 'image', 'separator'} and not item.datasetId:
        raise ValueError('Configure a dataset for every chart before publishing')
