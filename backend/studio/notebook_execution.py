"""Notebook subprocess supervision, isolated from ML imports and ETL previews."""

import json
import multiprocessing
import os
import shutil
import time
from pathlib import Path

from studio.db import DATA_DIR, Record, insert, now, session, update
from studio.notebook_cache import read_result, write_result
from studio.notebook_storage import check_storage, cleanup_job, storage_directory


def child_execute(job, kind, result_path):
    try:
        if kind == 'notebook-query':
            from studio.notebook_query import execute_query
            from studio.notebook_views import query_asset

            asset = query_asset(job)

            if job.get('view'):
                from studio.notebook_views import validate_view

                result = validate_view(asset)
            else:
                result = execute_query(asset, job['query'])
        else:
            from studio.etl_execution import execute

            result = execute(job, kind)
        if 'cell' in result:
            from studio.notebook_cache import save_cell

            result = save_cell(job, result['cell'], result_path)
        payload = {'result': result}
    except Exception as error:
        payload = {'error': str(error)}
    Path(result_path).write_text(json.dumps(payload, allow_nan=False))


def resident_bytes(pid):
    try:
        for line in Path(f'/proc/{pid}/status').read_text().splitlines():
            if line.startswith('VmRSS:'):
                return int(line.split()[1]) * 1024
    except FileNotFoundError:
        return 0
    return 0


def check_process(job, memory, timing, query):
    peak, budget = memory
    deadline, timeout = timing
    if peak > budget:
        raise MemoryError(
            f'Notebook subprocess exceeded {budget} bytes of memory; filter or simplify the data'
        )
    if time.monotonic() > deadline:
        raise TimeoutError(
            f'Notebook {"query" if query else "generation"} exceeded {timeout} seconds'
        )
    if not query:
        check_storage(storage_directory(job['notebookId'], job['id']))
    with session() as db:
        record = db.get(Record, job['id'])
        if record is None or record.data['status'] == 'cancelled':
            raise InterruptedError('Notebook query cancelled')


def supervised_execute(job, kind):
    query = kind == 'notebook-query'
    timeout = int(
        os.environ.get(
            'NOTEBOOK_QUERY_TIMEOUT_SECONDS' if query else 'NOTEBOOK_TIMEOUT_SECONDS',
            '30' if query else '300',
        )
    )
    budget = int(os.environ.get('NOTEBOOK_PROCESS_MEMORY_BYTES', 768 * 1024**2))
    directory = DATA_DIR / 'notebook-jobs' / job['id']
    directory.mkdir(parents=True, exist_ok=True)
    result_path = directory / 'result.json'
    process = multiprocessing.get_context('spawn').Process(
        target=child_execute, args=(job, kind, str(result_path))
    )
    deadline = time.monotonic() + timeout
    peak = 0
    try:
        process.start()
        while process.is_alive():
            process.join(timeout=0.1)
            peak = max(peak, resident_bytes(process.pid))
            check_process(job, (peak, budget), (deadline, timeout), query)
            (DATA_DIR / 'notebook-worker.heartbeat').touch()
        if process.exitcode != 0 or not result_path.exists():
            raise ValueError(
                'Notebook subprocess stopped without a complete result (memory or process limit)'
            )
        payload = json.loads(result_path.read_text())
        if 'error' in payload:
            raise ValueError(payload['error'])
        return payload['result'], peak
    finally:
        if process.is_alive():
            process.terminate()
            process.join(timeout=2)
            if process.is_alive():
                process.kill()
                process.join()
        process.close()
        shutil.rmtree(directory, ignore_errors=True)


def process_notebook(job, kind):
    started = time.monotonic()
    if not job.get('notebookId'):
        with session() as db:
            job = {**job, 'notebookId': db.get(Record, job['id']).parent_id}
    try:
        result = (
            read_result(job)
            if kind == 'notebook-query' and not job.get('view')
            else None
        )
        peak = 0
        if result is None:
            result, peak = supervised_execute(job, kind)
        with session() as db:
            record = db.get(Record, job['id'])
            if record is None or record.data['status'] == 'cancelled':
                cleanup_job(job)
                return
            if kind == 'notebook-run' or job.get('view'):
                result['statistics'] = {
                    'seconds': time.monotonic() - started,
                    'peakMemoryBytes': peak,
                }
                resource = insert(db, 'notebook-chart', result, record.parent_id)
                result = {'snapshotId': resource['id']}
            else:
                result = write_result(job, result)
            update(record, status='completed', result=result, finishedAt=now())
    except Exception as error:
        cleanup_job(job)
        with session() as db:
            record = db.get(Record, job['id'])
            if record and record.data['status'] != 'cancelled':
                update(record, status='failed', error=str(error), finishedAt=now())
