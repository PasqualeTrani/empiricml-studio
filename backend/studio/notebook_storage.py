"""Immutable Notebook files; publication follows durable file completion."""

import os
import shutil
from pathlib import Path

from studio.db import DATA_DIR


def storage_directory(notebook_id, job_id):
    return DATA_DIR / 'notebooks' / notebook_id / job_id


def asset_path(descriptor):
    path = (DATA_DIR / descriptor['path']).resolve()
    if not path.is_relative_to((DATA_DIR / 'notebooks').resolve()):
        raise ValueError('Invalid Notebook storage path')
    return path


def publish_file(temporary, path):
    with temporary.open('rb') as handle:
        os.fsync(handle.fileno())
    temporary.replace(path)
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def file_size(path):
    try:
        return path.stat().st_size if path.is_file() else 0
    except FileNotFoundError:
        # The child may atomically publish or remove a partial file during polling.
        return 0


def check_storage(directory):
    minimum = int(os.environ.get('NOTEBOOK_MIN_FREE_BYTES', 1024**3))
    maximum = int(os.environ.get('NOTEBOOK_MAX_SNAPSHOT_BYTES', 2 * 1024**3))
    if shutil.disk_usage(DATA_DIR).free < minimum:
        raise ValueError(f'Notebook free disk space fell below {minimum} bytes')
    if directory.exists() and any(file_size(p) > maximum for p in directory.iterdir()):
        raise ValueError(f'Notebook snapshot exceeded {maximum} bytes; filter the data')


def cleanup_job(job):
    if job.get('notebookId'):
        shutil.rmtree(
            storage_directory(job['notebookId'], job['id']), ignore_errors=True
        )


def copy_files(values, notebook_id, resource_id):
    if values.get('formatVersion') != 2:
        return values
    source = asset_path(values['snapshot'])
    directory = storage_directory(notebook_id, resource_id)
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / source.name
    try:
        shutil.copyfile(source, path.with_suffix('.partial'))
        publish_file(path.with_suffix('.partial'), path)
    except Exception:
        shutil.rmtree(directory, ignore_errors=True)
        raise
    values['snapshot']['path'] = str(path.relative_to(DATA_DIR))
    return values


def descriptor(path, **values):
    return {
        **values,
        'path': str(Path(path).relative_to(DATA_DIR)),
        'bytes': path.stat().st_size,
    }


def remove_notebook_files(identifier):
    from studio.notebook_cache import cache_lock

    shutil.rmtree(DATA_DIR / 'notebooks' / identifier, ignore_errors=True)
    with cache_lock():
        shutil.rmtree(
            DATA_DIR / 'notebook-query-cache' / identifier, ignore_errors=True
        )


def cleanup_orphans(db):
    from sqlalchemy import select
    from studio.db import Record

    owners = set(db.scalars(select(Record.id).where(Record.kind == 'diagram')))
    for directory in (DATA_DIR / 'notebooks').glob('*'):
        if directory.is_dir() and directory.name not in owners:
            remove_notebook_files(directory.name)
