"""Shared query cache with TTL, bounded disk use and immutable keys."""

import fcntl
import hashlib
import json
import os
import time
from contextlib import contextmanager
from pathlib import Path

from studio.db import DATA_DIR


def cache_key(asset_id, query):
    return hashlib.sha256(
        json.dumps([asset_id, query], sort_keys=True, allow_nan=False).encode()
    ).hexdigest()


def cache_directory(notebook_id):
    directory = DATA_DIR / 'notebook-query-cache' / notebook_id
    directory.mkdir(parents=True, exist_ok=True)
    return directory


@contextmanager
def cache_lock():
    root = DATA_DIR / 'notebook-query-cache'
    root.mkdir(parents=True, exist_ok=True)
    with (root / '.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def cache_path(notebook_id, key):
    return cache_directory(notebook_id) / f'{key}.json'


def read_result(job):
    path = cache_path(job['notebookId'], job['cacheKey'])
    ttl = int(os.environ.get('NOTEBOOK_QUERY_CACHE_SECONDS', '600'))
    with cache_lock():
        if path.exists() and time.time() - path.stat().st_mtime < ttl:
            return json.loads(path.read_text())
    return None


def save_cell(job, value, result_path):
    temporary = Path(result_path).with_suffix('.cell')
    temporary.write_text(
        value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    )
    size = temporary.stat().st_size
    maximum = int(os.environ.get('NOTEBOOK_QUERY_CACHE_BYTES', 256 * 1024**2))
    if size > maximum - 2048:
        raise ValueError('Cell exceeds the configured query cache budget')
    with cache_lock():
        prune_files(size + 2048)
        temporary.replace(
            cache_path(job['notebookId'], job['cacheKey']).with_suffix('.cell')
        )
    return {'download': True, 'bytes': size}


def write_result(job, result):
    path = cache_path(job['notebookId'], job['cacheKey'])
    with cache_lock():
        temporary = path.with_suffix('.partial')
        try:
            temporary.write_text(
                json.dumps(result, ensure_ascii=False, allow_nan=False)
            )
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
        prune_files()
        if not path.exists():
            raise ValueError('Query result exceeds the configured cache budget')
    return {'cacheKey': job['cacheKey']}


def prune_files(reserved=0):
    root = DATA_DIR / 'notebook-query-cache'
    files = sorted(root.glob('*/*'), key=lambda path: path.stat().st_mtime)
    total = sum(path.stat().st_size for path in files)
    maximum = (
        int(os.environ.get('NOTEBOOK_QUERY_CACHE_BYTES', 256 * 1024**2)) - reserved
    )
    ttl = int(os.environ.get('NOTEBOOK_QUERY_CACHE_SECONDS', '600'))
    for path in files:
        if not path.exists():
            continue
        if path.suffix == '.partial':
            total -= path.stat().st_size
            path.unlink()
            continue
        if total > maximum or time.time() - path.stat().st_mtime >= ttl:
            total -= remove_cached_entry(path)


def remove_cached_entry(path):
    removed = 0
    for sibling in (path.with_suffix('.json'), path.with_suffix('.cell')):
        if sibling.exists():
            removed += sibling.stat().st_size
            sibling.unlink()
    return removed


def prune_cache():
    with cache_lock():
        prune_files()
