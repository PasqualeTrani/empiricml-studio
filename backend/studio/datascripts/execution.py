"""Lease a container, service its connections and publish only validated Parquet."""

import json
import multiprocessing
import os
import shutil
import time
from uuid import uuid4

from studio.datascripts.broker import serve
from studio.db import DATA_DIR


class InterruptedRun(RuntimeError):
    """The manager stopped an accepted execution; never retry implicitly."""


def cancel_requests(job_id):
    root = DATA_DIR / 'datascript-isolation'
    for path in [*root.glob('*/ready.json'), *root.glob('*/running.json')]:
        try:
            if json.loads(path.read_text()).get('jobId') == job_id:
                (path.parent / 'cancel').touch()
        except FileNotFoundError:
            continue


def prepare(directory, job, timeout):
    for name in ('inputs', 'output', 'channel'):
        path = directory / name
        path.mkdir(parents=True)
        path.chmod(0o777 if name == 'output' else 0o755)
    script = directory / 'inputs' / 'script.py'
    script.write_text(job['configuration']['code'])
    script.chmod(0o444)
    request = {
        'expires': time.time() + timeout,
        'jobId': job['id'],
        'projectId': job['projectId'],
        'environmentVersion': job['environmentVersion'],
    }
    (directory / 'pending.json').write_text(json.dumps(request))
    (directory / 'lease').touch()


def wait_for_response(directory, broker, deadline):
    while not (directory / 'channel' / 'broker.sock').exists():
        if not broker.is_alive() or time.monotonic() > deadline:
            raise RuntimeError('Connection service could not start')
        time.sleep(0.05)
    (directory / 'pending.json').replace(directory / 'ready.json')
    response = directory / 'response.json'
    while not response.exists():
        (directory / 'lease').touch()
        (DATA_DIR / 'worker.heartbeat').touch()
        if time.monotonic() > deadline:
            raise TimeoutError('Datascript exceeded the configured timeout')
        time.sleep(0.1)
    return json.loads(response.read_text())


def publish(directory, job, payload):
    from studio.etl_execution import controlled_execute

    job['logs'] = payload.get('logs', '')[:16000]
    if payload.get('interrupted'):
        raise InterruptedRun(payload['error'])
    if 'error' in payload:
        raise ValueError(payload['error'])
    path = directory / 'output' / 'result.parquet'
    if path.is_symlink() or not path.is_file():
        raise ValueError('Datascript did not produce a regular Parquet file')
    result = controlled_execute({**job, 'isolatedOutput': str(path)}, 'etl-publish')
    result['provenance'] = {
        'datascriptId': job['configuration']['id'],
        'runId': job['id'],
        'revision': job['revision'],
        'environmentVersion': job['environmentVersion'],
    }
    return result


def cleanup(directory, broker, complete):
    if broker is not None:
        if broker.is_alive():
            broker.terminate()
            broker.join(2)
            if broker.is_alive():
                broker.kill()
                broker.join()
        broker.close()
    if not directory.exists():
        return
    pending = any(
        (directory / name).exists() for name in ('ready.json', 'running.json')
    )
    if complete or not pending:
        shutil.rmtree(directory)
    else:
        # The manager must remove the container before its mounts can disappear.
        (directory / 'cancel').touch()


def execute(job):
    timeout = int(os.environ.get('DATASCRIPT_TIMEOUT_SECONDS', '300'))
    directory = DATA_DIR / 'datascript-isolation' / uuid4().hex
    broker = None
    complete = False
    try:
        prepare(directory, job, timeout)
        broker = multiprocessing.get_context('spawn').Process(
            target=serve,
            args=(directory / 'channel' / 'broker.sock', job),
        )
        broker.start()
        payload = wait_for_response(directory, broker, time.monotonic() + timeout)
        complete = True
        return publish(directory, job, payload)
    finally:
        cleanup(directory, broker, complete)
