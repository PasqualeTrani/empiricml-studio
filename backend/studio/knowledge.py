"""Project-owned Knowledge persistence with atomic optimistic concurrency."""

import json

from fastapi import HTTPException
from sqlalchemy import update
from studio.db import Record, insert, now
from studio.records import records, require

SUMMARY_FIELDS = ('id', 'projectId', 'title', 'createdAt', 'updatedAt', 'revision')


def collection(db, project_id, kind):
    require(db, project_id, 'project')
    return [
        {
            **{key: record.data[key] for key in SUMMARY_FIELDS},
            'sizeBytes': resource_size(db, record),
        }
        for record in records(db, kind, project_id)
    ]


def create(db, project_id, kind, body):
    require(db, project_id, 'project')
    if kind == 'diagram' and any(
        shape.kind == 'image' for shape in body.definition.shapes
    ):
        raise HTTPException(422, 'Copy images through the Schema copy endpoint')
    return insert(
        db,
        kind,
        {**body.model_dump(), 'projectId': project_id, 'revision': 1},
        project_id,
    )


def save(db, identifier, kind, body):
    record = require(db, identifier, kind)
    if kind == 'diagram':
        from studio.diagram_images import validate_assets

        validate_assets(db, body.definition, identifier)
    payload = {
        **record.data,
        **body.model_dump(),
        'revision': body.revision + 1,
        'updatedAt': now(),
    }
    result = db.execute(
        update(Record)
        .where(
            Record.id == identifier,
            Record.kind == kind,
            Record.data['revision'].as_integer() == body.revision,
        )
        .values(data=payload)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise HTTPException(409, 'Knowledge revision conflict')
    return payload


def resource_size(db, record):
    if record.kind == 'document':
        return len(record.data.get('markdown', '').encode('utf-8'))
    from studio.diagram_images import asset_path

    definition = json.dumps(record.data['definition'], ensure_ascii=False).encode(
        'utf-8'
    )
    return len(definition) + sum(
        asset_path(record.id, image.id).stat().st_size
        for image in records(db, 'diagram-image', record.id)
    )
