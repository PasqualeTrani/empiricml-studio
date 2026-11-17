"""Standard notebooks stored as immutable files with a transactional revision pointer."""

import json
import os
import shutil
import tempfile
from copy import deepcopy
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import event, update
from studio.db import DATA_DIR, Record, insert_record, now
from studio.records import records, require

MAX_BYTES = 16 * 1024 * 1024
KIND = 'python-notebook'


def validate_document(document):
    if not isinstance(document, dict) or document.get('nbformat') != 4:
        raise ValueError('A version 4 .ipynb notebook is required')
    if not isinstance(document.get('metadata'), dict):
        raise ValueError('Notebook metadata must be an object')
    cells = document.get('cells')
    if not isinstance(cells, list) or len(cells) > 10000:
        raise ValueError('Notebook must contain at most 10000 cells')
    for cell in cells:
        validate_cell(cell)
    minor = document.get('nbformat_minor')
    if type(minor) is not int or minor < 0:
        raise ValueError('Notebook minor format version must be a nonnegative integer')
    validate_language(document['metadata'])
    data = deepcopy(document)
    data['metadata']['kernelspec'] = {
        'name': 'studio',
        'display_name': 'Python · Studio',
        'language': 'python',
    }
    encoded = json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
    if len(encoded) > MAX_BYTES:
        raise ValueError('Notebook exceeds the 16 MiB document/output budget')
    return data


def validate_language(metadata):
    for key, field in [('language_info', 'name'), ('kernelspec', 'language')]:
        value = metadata.get(key, {})
        if not isinstance(value, dict):
            raise ValueError('Notebook language metadata must be an object')
        language = value.get(field, 'python')
        if not isinstance(language, str) or language.lower() != 'python':
            raise ValueError('Only Python kernels are supported')


def validate_cell(cell):
    if not isinstance(cell, dict) or cell.get('cell_type') not in {
        'code',
        'markdown',
    }:
        raise ValueError('Only Python and Markdown cells are supported')
    if not isinstance(cell.get('metadata'), dict):
        raise ValueError('Cell metadata must be an object')
    source = cell.get('source')
    if not isinstance(source, str) and not (
        isinstance(source, list) and all(isinstance(line, str) for line in source)
    ):
        raise ValueError('Cell source must be text')


def empty_document():
    return {'nbformat': 4, 'nbformat_minor': 5, 'metadata': {}, 'cells': []}


def summary(record):
    return {
        **{key: value for key, value in record.data.items() if key != 'contentPath'},
        'sizeBytes': content_path(record).stat().st_size,
    }


def collection(db, project_id):
    require(db, project_id, 'project')
    return [summary(record) for record in records(db, KIND, project_id)]


def content_path(record):
    root = (DATA_DIR / 'python-notebooks' / record.parent_id / record.id).resolve()
    path = DATA_DIR / record.data['contentPath']
    if path.is_symlink() or not path.resolve().is_relative_to(root):
        raise ValueError('Invalid notebook content path')
    return path


def read(record):
    return json.loads(content_path(record).read_text(encoding='utf-8'))


def write(project_id, identifier, document):
    directory = DATA_DIR / 'python-notebooks' / project_id / identifier
    directory.mkdir(parents=True, exist_ok=True)
    minimum = int(os.environ.get('STUDIO_NOTEBOOK_MIN_FREE_BYTES', '268435456'))
    if shutil.disk_usage(directory).free < minimum + MAX_BYTES:
        raise ValueError(
            'Insufficient disk space to save the notebook; free space and retry'
        )
    destination = directory / f'{uuid4().hex}.ipynb'
    descriptor, temporary = tempfile.mkstemp(dir=directory, suffix='.tmp')
    try:
        with os.fdopen(descriptor, 'w', encoding='utf-8') as stream:
            json.dump(document, stream, ensure_ascii=False, allow_nan=False)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, destination)
    finally:
        Path(temporary).unlink(missing_ok=True)
    return str(destination.relative_to(DATA_DIR))


def create(db, project_id, title, document=None):
    validate_title(title)
    require(db, project_id, 'project')
    document = validate_document(document if document is not None else empty_document())
    validate_dataset_references(db, project_id, document)
    identifier = uuid4().hex
    path = write(project_id, identifier, document)
    event.listen(
        db,
        'after_rollback',
        lambda _: (DATA_DIR / path).unlink(missing_ok=True),
        once=True,
    )
    data = insert_record(
        db,
        Record(
            id=identifier,
            kind=KIND,
            parent_id=project_id,
            data={
                'projectId': project_id,
                'title': title,
                'revision': 1,
                'contentPath': path,
                'resourceType': KIND,
            },
        ),
    )
    return {key: value for key, value in data.items() if key != 'contentPath'}


def save(db, identifier, revision, changes):
    title = changes.get('title')
    if title is not None:
        validate_title(title)
    document = changes.get('document')
    record = require(db, identifier, KIND)
    if record.data['revision'] != revision:
        raise HTTPException(409, 'Notebook revision conflict; reload or save a copy')
    values = {**record.data, 'revision': revision + 1, 'updatedAt': now()}
    if title is not None:
        values['title'] = title
    if document is not None:
        validate_dataset_references(db, record.parent_id, validate_document(document))
        values['contentPath'] = write(
            record.parent_id, identifier, validate_document(document)
        )
    result = db.execute(
        update(Record)
        .where(
            Record.id == identifier,
            Record.data['revision'].as_integer() == revision,
        )
        .values(data=values)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise HTTPException(409, 'Notebook revision conflict; reload or save a copy')
    return {key: value for key, value in values.items() if key != 'contentPath'}


def delete(db, identifier):
    import shutil

    record = require(db, identifier, KIND)
    shutil.rmtree(
        DATA_DIR / 'python-notebooks' / record.parent_id / record.id, ignore_errors=True
    )
    db.delete(record)


def validate_title(title):
    import re

    if (
        not isinstance(title, str)
        or not 1 <= len(title) <= 240
        or re.search(r'[/\\\x00-\x1f]', title)
    ):
        raise ValueError(
            'Notebook title must contain 1–240 characters without path separators or control characters'
        )


def validate_dataset_references(db, project_id, document):
    for cell in document['cells']:
        reference = cell.get('metadata', {}).get('studioDataset')
        if reference is None:
            continue
        if not isinstance(reference, dict):
            raise ValueError('Notebook dataset reference must be an object')
        dataset = require(db, reference.get('projectDatasetId'), 'project-dataset')
        version = require(db, reference.get('snapshotId'))
        if dataset.parent_id != project_id or version.parent_id != dataset.id:
            raise ValueError(
                'Notebook dataset snapshot belongs to another project or dataset'
            )
        if version.kind not in {'dataset', 'notebook-dataset-snapshot'}:
            raise ValueError('Notebook dataset snapshot is unavailable')
