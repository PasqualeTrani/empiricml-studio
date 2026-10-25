"""Temporary browser file snapshots, never paths on the user's computer."""

import os
import shutil
from contextlib import contextmanager
from pathlib import PurePosixPath
from uuid import UUID, uuid4

from fastapi import HTTPException
from studio.db import DATA_DIR

MAX_LOCAL_FILE_BYTES = 256 * 1024 * 1024


def browser_connector(record):
    return (
        record['kind'] == 'local'
        and record['configuration'].get('location') == 'browser'
    )


def validate_directory(configuration):
    UUID(configuration.get('directoryId', ''))
    name = configuration.get('directory', '')
    if not name.strip() or len(name) > 255 or any(c in name for c in '/\\\x00'):
        raise ValueError('Select a folder on your computer')


def validate_browser_source(connector, source):
    if source.get('directoryId') != connector['configuration']['directoryId']:
        raise ValueError('The connector folder changed; select the file again')
    path = source['path']
    if (
        PurePosixPath(path).is_absolute()
        or any(part in {'', '.', '..'} for part in path.split('/'))
        or any(c in path for c in '\\:\x00')
    ):
        raise ValueError('File must remain inside the selected folder')


def input_path(relative):
    root = (DATA_DIR / 'local-inputs').resolve()
    path = (DATA_DIR / relative).resolve()
    if not path.is_relative_to(root) or path.parent == root:
        raise ValueError('Invalid browser input snapshot')
    return path


def cleanup_input(job):
    if job.get('localInput'):
        shutil.rmtree(input_path(job['localInput']).parent, ignore_errors=True)


@contextmanager
def staged_input(upload):
    directory = DATA_DIR / 'local-inputs' / uuid4().hex
    directory.mkdir(parents=True)
    path = directory / 'source'
    try:
        size = 0
        with path.open('wb') as target:
            while chunk := upload.file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_LOCAL_FILE_BYTES:
                    raise HTTPException(413, 'Local file exceeds 256 MiB')
                target.write(chunk)
            target.flush()
            os.fsync(target.fileno())
        yield str(path.relative_to(DATA_DIR))
    except BaseException:
        shutil.rmtree(directory, ignore_errors=True)
        raise
    finally:
        upload.file.close()
