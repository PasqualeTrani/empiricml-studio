"""Validated, immutable images owned by a Schema, including its undo history."""

import io
import os
import shutil
import warnings
from copy import deepcopy
from pathlib import Path

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import event
from studio.db import DATA_DIR, Record, insert, update
from studio.records import require

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 25_000_000


def decode(filename, content):
    if Path(filename or '').suffix.lower() not in {'.png', '.jpg', '.jpeg'}:
        raise HTTPException(422, 'Choose a PNG or JPEG file')
    if len(content) > MAX_BYTES:
        raise HTTPException(413, 'Image exceeds 10 MiB')
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(content)) as original:
                if original.format not in {'PNG', 'JPEG'}:
                    raise ValueError('Only PNG and JPEG images are supported')
                if original.width * original.height > MAX_PIXELS:
                    raise ValueError('Image exceeds 25 million pixels')
                if getattr(original, 'n_frames', 1) != 1:
                    raise ValueError('Animated images are not supported')
                original.verify()
            with Image.open(io.BytesIO(content)) as original:
                original.load()
                image = ImageOps.exif_transpose(original).convert('RGBA')
                output = io.BytesIO()
                image.save(output, format='PNG')
                return output.getvalue(), image.width, image.height
    except (
        ValueError,
        SyntaxError,
        OSError,
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as error:
        raise HTTPException(422, f'Invalid image: {error}') from None


def asset_path(diagram_id, asset_id):
    # IDs come from owned records, never directly from filesystem input.
    if not all(value.isalnum() for value in (diagram_id, asset_id)):
        raise HTTPException(404, 'Image unavailable')
    return DATA_DIR / 'diagram-images' / diagram_id / f'{asset_id}.png'


def persist(db, diagram_id, decoded):
    content, width, height = decoded
    resource = insert(
        db,
        'diagram-image',
        {
            'width': width,
            'height': height,
            'mediaType': 'image/png',
        },
        diagram_id,
    )
    path = asset_path(diagram_id, resource['id'])
    path.parent.mkdir(parents=True, exist_ok=True)
    event.listen(
        db, 'after_rollback', lambda _: path.unlink(missing_ok=True), once=True
    )
    try:
        with path.open('xb') as output:
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return resource


def upload(db, diagram_id, filename, content):
    require(db, diagram_id, 'diagram')
    return persist(db, diagram_id, decode(filename, content))


def asset(db, diagram_id, asset_id):
    require(db, diagram_id, 'diagram')
    resource = require(db, asset_id, 'diagram-image')
    if resource.parent_id != diagram_id:
        raise HTTPException(404, 'Image does not belong to this Schema')
    return resource.data


def validate_assets(db, definition, diagram_id):
    for shape in definition.shapes:
        if shape.kind == 'image':
            asset(db, diagram_id, shape.assetId)


def copy_diagram(db, diagram_id, body):
    original = require(db, diagram_id, 'diagram')
    validate_assets(db, body.definition, diagram_id)
    definition = deepcopy(body.definition.model_dump())
    copied = insert(
        db,
        'diagram',
        {
            'title': body.title,
            'definition': definition,
            'projectId': original.parent_id,
            'revision': 1,
        },
        original.parent_id,
    )
    assets = {}
    for shape in definition['shapes']:
        if shape['kind'] != 'image':
            continue
        identifier = shape['assetId']
        if identifier not in assets:
            source = asset(db, diagram_id, identifier)
            assets[identifier] = persist(
                db,
                copied['id'],
                (
                    asset_path(diagram_id, identifier).read_bytes(),
                    source['width'],
                    source['height'],
                ),
            )['id']
        shape['assetId'] = assets[identifier]
    update(db.get(Record, copied['id']), definition=definition)
    return db.get(Record, copied['id']).data


def remove_files(diagram_id):
    shutil.rmtree(DATA_DIR / 'diagram-images' / diagram_id, ignore_errors=True)
