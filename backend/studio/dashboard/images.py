"""Owned immutable images and independent dashboard copies."""

from copy import deepcopy
from uuid import uuid4

from studio import diagram_images
from studio.db import insert, update
from studio.records import require


def asset(db, identifier, asset_id):
    require(db, identifier, 'dashboard')
    resource = require(db, asset_id, 'diagram-image')
    if resource.parent_id != identifier:
        raise ValueError('Image belongs to another dashboard')
    return resource.data


def duplicate(db, identifier, body):
    original = require(db, identifier, 'dashboard')
    from studio.dashboard.storage import validate

    validate(db, identifier, body.definition)
    definition = deepcopy(body.definition.model_dump())
    copied = insert(
        db,
        'dashboard',
        {
            'projectId': original.parent_id,
            'title': body.title,
            'description': body.description,
            'revision': 1,
            'draft': definition,
            'published': None,
            'publishedAt': None,
        },
        original.parent_id,
    )
    db.flush()
    assets = {}
    for page in definition['pages']:
        page['id'] = uuid4().hex
        for item in page['items']:
            item['id'] = uuid4().hex
            if not item['assetId']:
                continue
            source_id = item['assetId']
            if source_id not in assets:
                resource = asset(db, identifier, source_id)
                assets[source_id] = diagram_images.persist(
                    db,
                    copied['id'],
                    (
                        diagram_images.asset_path(identifier, source_id).read_bytes(),
                        resource['width'],
                        resource['height'],
                    ),
                )['id']
            item['assetId'] = assets[source_id]
    update(require(db, copied['id']), draft=definition)
    return require(db, copied['id']).data
