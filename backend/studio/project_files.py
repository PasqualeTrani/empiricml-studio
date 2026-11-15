"""Immutable project attachments; paths are derived only from internal identifiers."""

import os
import re
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import event, text
from studio.db import DATA_DIR, insert, session
from studio.records import records, require

router = APIRouter(prefix='/api/v1')
MAX_FILE_BYTES = 256 * 1024 * 1024


def file_path(identifier):
    if not re.fullmatch(r'[0-9a-f]{32}', identifier):
        raise ValueError('Invalid file identifier')
    return DATA_DIR / 'project-files' / identifier


def file_format(name):
    extension = Path(name).suffix.lower()
    formats = {
        '.csv': 'csv',
        '.parquet': 'parquet',
        '.xlsx': 'excel',
        '.xls': 'excel',
        '.xlsb': 'excel',
    }
    if extension not in formats:
        raise ValueError('Select a CSV, Parquet or Excel file from Knowledge → Files')
    return formats[extension]


def snapshot(db, project_id, associations):
    from studio.datascripts.storage import validate_alias

    result = {}
    for alias, identifier in associations.items():
        validate_alias(alias)
        record = require(db, identifier, 'project-file')
        if record.parent_id != project_id:
            raise ValueError('File belongs to another project')
        result[alias] = dict(record.data)
    return result


def cleanup_after_commit(db, record):
    if record.kind == 'project-file':
        path = file_path(record.id)
        event.listen(
            db, 'after_commit', lambda _: path.unlink(missing_ok=True), once=True
        )


@router.get('/projects/{identifier}/files')
def collection(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [record.data for record in records(db, 'project-file', identifier)]


@router.post('/projects/{identifier}/files/upload', status_code=201)
def upload(identifier: str, file: UploadFile = File(...)):
    path = None
    try:
        with session() as db:
            # Serialize project deletion with upload publication.
            db.execute(text('BEGIN IMMEDIATE'))
            require(db, identifier, 'project')
            name = file.filename or 'file'
            if any(ord(char) < 32 or ord(char) == 127 for char in name):
                raise ValueError('File name contains control characters')
            result = insert(
                db,
                'project-file',
                {'projectId': identifier, 'name': name, 'size': 0},
                identifier,
            )
            path = file_path(result['id'])
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open('xb') as target:
                size = 0
                while chunk := file.file.read(1024 * 1024):
                    size += len(chunk)
                    if size > MAX_FILE_BYTES:
                        raise HTTPException(413, 'File exceeds 256 MiB')
                    target.write(chunk)
                target.flush()
                os.fsync(target.fileno())
            result['size'] = size
        return result
    except BaseException:
        if path is not None:
            path.unlink(missing_ok=True)
        raise
    finally:
        file.file.close()


@router.get('/files/{identifier}/download')
def download(identifier: str):
    with session() as db:
        record = require(db, identifier, 'project-file')
        return FileResponse(
            file_path(record.id),
            filename=record.data['name'],
            media_type='application/octet-stream',
            headers={'X-Content-Type-Options': 'nosniff'},
        )
