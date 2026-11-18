"""Isolated ETL execution; validated immutable files publish with records atomically."""

import json
import multiprocessing
import os
import shutil
import time
from pathlib import Path

import polars as pl
from studio.connector_secrets import safe_error
from studio.connectors import connector
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, Record, now, session, update
from studio.etl_graph import compile_graph
from studio.serialization import json_safe


def execute(job, kind):
    if kind == 'etl-run':
        from studio.project_datasets import record_start

        record_start(job['id'], now())
    if kind == 'connector-test':
        try:
            return connector(next(iter(job['connectors'].values()))).test()
        except Exception as error:
            raise ValueError(
                f'Connection test failed ({type(error).__name__}); verify settings and credentials'
            ) from None
    config = job['configuration']
    if kind in {'datascript-run', 'etl-publish'}:
        return execute_isolated(job, kind)
    if kind == 'etl-schemas':
        from studio.etl_analysis import analyze_graph

        return analyze_graph(config['definition'], job['datasets'], job['issues'])
    target = job.get('nodeId') if kind == 'etl-preview' else None
    frame, disconnected = compile_graph(
        config['definition'], job['datasets'], target, job.get('models')
    )
    if kind == 'etl-preview':
        result = frame.limit(5).collect()
        return {
            'columns': columns(result.schema),
            'rows': json_safe(result.to_dicts()),
            'disconnected': disconnected,
        }
    return materialize_output(frame, job, kind)


def execute_isolated(job, kind):
    if kind == 'datascript-run':
        from studio.datascripts.execution import execute as execute_datascript

        return execute_datascript(job)
    return materialize_output(pl.scan_parquet(job['isolatedOutput']), job, 'etl-run')


def materialize_output(frame, job, kind):
    config = job['configuration']
    path = DATA_DIR / job['output']['path']
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.partial')
    try:
        frame.sink_parquet(temporary)
        persisted = pl.scan_parquet(temporary)
        schema = persisted.collect_schema()
        from studio.validation import ROW_ID

        if not schema or ROW_ID in schema:
            raise ValueError(
                'Output schema is empty or contains a reserved row identifier'
            )
        count = persisted.select(pl.len()).collect().item()
        preview = json_safe(persisted.head(5).collect().to_dicts())
        with temporary.open('rb') as handle:
            os.fsync(handle.fileno())
        temporary.replace(path)
        descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)
        return {
            'name': job['output'].get('name', path.name),
            'projectDatasetId': job['output']['projectDatasetId'],
            'rows': count,
            'columns': columns(schema),
            'preview': preview,
            'path': str(path.relative_to(DATA_DIR)),
            'projectId': config['projectId'],
            'provenance': {
                'source': config.get('source'),
                'etlId': config['id'] if kind == 'etl-run' else None,
                'runId': job['id'],
                'inputVersions': job.get('inputVersions', {}),
                'modelVersions': job.get('modelVersions', {}),
            },
        }
    finally:
        temporary.unlink(missing_ok=True)


def columns(schema):
    return [{'name': name, 'type': str(dtype)} for name, dtype in schema.items()]


def child_execute(job, kind, result_path):
    try:
        payload = {'result': execute(job, kind)}
    except Exception as error:
        payload = {'error': safe_error(error, job['connectors'])}
    Path(result_path).write_text(json.dumps(json_safe(payload)))


def controlled_execute(job, kind):
    from studio.etl_isolation import has_custom, isolated_execute

    if kind == 'datascript-run':
        from studio.datascripts.execution import execute as execute_datascript

        return execute_datascript(job)
    definition = job.get('configuration', {}).get('definition')
    if kind != 'etl-publish' and definition and has_custom(definition):
        return isolated_execute(job, kind)
    return supervised_execute(job, kind)


def supervised_execute(job, kind):
    timeout = int(os.environ.get('ETL_TIMEOUT_SECONDS', '300'))
    directory = DATA_DIR / 'etl-jobs' / job['id']
    directory.mkdir(parents=True, exist_ok=True)
    result_path = directory / 'result.json'
    process = multiprocessing.get_context('spawn').Process(
        target=child_execute, args=(job, kind, str(result_path))
    )
    deadline = time.monotonic() + timeout
    try:
        process.start()
        while process.is_alive() and time.monotonic() < deadline:
            process.join(timeout=0.5)
            if kind == 'etl-schemas':
                continue
            (
                DATA_DIR
                / (
                    'preview-worker.heartbeat'
                    if kind == 'etl-preview'
                    else 'worker.heartbeat'
                )
            ).touch()
        if process.is_alive():
            raise TimeoutError('ETL operation exceeded the configured timeout')
        if process.exitcode != 0 or not result_path.exists():
            raise ValueError('ETL subprocess stopped without a complete result')
        payload = json.loads(result_path.read_text())
        if 'error' in payload:
            raise ValueError(payload['error'])
        return payload['result']
    finally:
        if process.is_alive():
            process.terminate()
            process.join(timeout=2)
            if process.is_alive():
                process.kill()
                process.join()
        process.close()
        shutil.rmtree(directory, ignore_errors=True)


def process_etl(job, kind):
    try:
        result = controlled_execute(job, kind)
        with session() as db:
            from sqlalchemy import text

            db.execute(text('BEGIN IMMEDIATE'))
            if kind in {'etl-run', 'datascript-run'}:
                if not dataset_path(result).is_file():
                    raise ValueError('Output file is missing')
                from studio.project_datasets import publish

                result = publish(db, job, result)
                if kind == 'etl-run':
                    update(
                        db.get(Record, job['configuration']['id']),
                        latestDatasetId=result['id'],
                    )
            update(
                db.get(Record, job['id']),
                status='completed',
                result=result,
                logs=job.get('logs', ''),
                finishedAt=now(),
            )
    except Exception as error:
        from studio.datascripts.execution import InterruptedRun

        cleanup_output(job, kind)
        with session() as db:
            update(
                db.get(Record, job['id']),
                status='interrupted' if isinstance(error, InterruptedRun) else 'failed',
                error=safe_error(error, job['connectors']),
                logs=job.get('logs', ''),
                finishedAt=now(),
            )

    if kind in {'etl-run', 'datascript-run'}:
        reconcile_output(job)


def cleanup_output(job, kind):
    from studio.datascripts.execution import cancel_requests
    from studio.etl_isolation import cancel_job_requests

    cancel_requests(job['id'])
    cancel_job_requests(job['id'])
    shutil.rmtree(DATA_DIR / 'etl-jobs' / job['id'], ignore_errors=True)
    if kind in {'etl-run', 'datascript-run'} and job.get('output'):
        directory = (DATA_DIR / job['output']['path']).parent
        shutil.rmtree(directory, ignore_errors=True)


def reconcile_output(job):
    from studio.project_datasets import reconcile
    from studio.records import require

    with session() as db:
        reconcile(db, require(db, job['output']['projectDatasetId']))
