"""Two independent ETL lanes; only this manager can control Docker."""

import json
import logging
import os
import shutil
import time

from studio.db import DATA_DIR

from studio_jupyter import containers

logger = logging.getLogger(__name__)
MAX_RESULT_BYTES = 8 * 1024 * 1024


def publish(directory, payload):
    temporary = directory / 'response.partial'
    try:
        temporary.write_text(json.dumps(payload))
        temporary.replace(directory / 'response.json')
    except FileNotFoundError:
        # The waiting caller may already have consumed and removed this request.
        return


def read_result(directory):
    path = directory / 'output' / 'result.json'
    if (
        path.is_symlink()
        or not path.is_file()
        or path.stat().st_size > MAX_RESULT_BYTES
    ):
        raise ValueError('Isolated ETL returned no valid result')
    return json.loads(path.read_text())


def launch(directory, lane):
    volume = containers.mounts()['/data']
    relative = str(directory.relative_to(DATA_DIR))
    return containers.run(
        'etl-' + lane,
        directory.name,
        ['python', '-m', 'studio.etl_runner'],
        {
            'image': os.environ.get('STUDIO_ETL_IMAGE', 'empiricml-studio-backend'),
            'budget': 'STUDIO_ETL',
            'default_cpus': '1',
            'mounts': [
                containers.volume_mount(volume, '/inputs', relative + '/inputs'),
                containers.volume_mount(volume, '/result', relative + '/output', False),
            ],
            'environment': {
                'DATA_DIR': '/inputs',
                'STUDIO_ETL_ISOLATED': '1',
                'PYTHONPATH': '/app',
                'POLARS_MAX_THREADS': '2',
                'OMP_NUM_THREADS': '1',
                'OPENBLAS_NUM_THREADS': '1',
            },
        },
    )


def run_request(directory, lane, stop):
    request = json.loads((directory / 'running.json').read_text())
    container = None
    try:
        if time.time() >= request['expires'] or caller_stopped(directory, stop):
            raise TimeoutError('Isolated ETL request expired')
        container = launch(directory, lane)
        from studio.project_datasets import record_start

        container.reload()
        record_start(request['jobId'], container.attrs['State']['StartedAt'])
        wait_for_exit(container, directory, request['expires'], stop)
        result = read_result(directory)
    except Exception as error:
        result = {'error': str(error)}
    finally:
        if container is not None:
            container.remove(force=True)
    if (directory / 'cancel').exists():
        shutil.rmtree(directory)
    else:
        publish(directory, result)


def work(lane, stop):
    root = DATA_DIR / 'etl-isolation' / lane
    root.mkdir(parents=True, exist_ok=True)
    recover(root, lane)
    while not stop.is_set():
        process_pending(root, lane, stop)
        for cancelled in root.glob('*/cancel'):
            if (cancelled.parent / 'response.json').exists():
                shutil.rmtree(cancelled.parent)
        cleanup_abandoned(root)
        stop.wait(0.1)


def wait_for_exit(container, directory, expires, stop):
    while True:
        container.reload()
        if container.status in {'exited', 'dead'}:
            break
        if caller_stopped(directory, stop):
            raise ValueError('Isolated ETL operation interrupted')
        if time.time() >= expires:
            raise TimeoutError('Isolated ETL operation exceeded the configured timeout')
        stop.wait(0.1)
    state = container.attrs['State']
    if state.get('OOMKilled'):
        raise ValueError('Isolated ETL exceeded the memory limit')
    if state['ExitCode'] != 0:
        raise ValueError('Isolated ETL process failed')


def recover(root, lane):
    for container in containers.owned_containers(role='etl-' + lane):
        container.remove(force=True)
    for running in root.glob('*/running.json'):
        if not (running.parent / 'response.json').exists():
            publish(running.parent, {'error': 'ETL manager restarted during execution'})


def process_pending(root, lane, stop):
    for ready in sorted(
        root.glob('*/ready.json'), key=lambda path: path.stat().st_mtime
    ):
        if stop.is_set():
            break
        try:
            ready.replace(ready.with_name('running.json'))
            run_request(ready.parent, lane, stop)
        except Exception:
            logger.exception('ETL manager request failed')
            publish(ready.parent, {'error': 'ETL manager request failed'})


def cleanup_abandoned(root):
    # Leave time for the trusted publisher (also bounded by an ETL timeout).
    retention = int(os.environ.get('ETL_TIMEOUT_SECONDS', '300')) + 60
    for response in root.glob('*/response.json'):
        try:
            age = time.time() - response.stat().st_mtime
        except FileNotFoundError:
            continue
        if age > retention:
            shutil.rmtree(response.parent, ignore_errors=True)


def caller_stopped(directory, stop):
    if stop.is_set() or (directory / 'cancel').exists():
        return True
    try:
        return time.time() - (directory / 'lease').stat().st_mtime > 15
    except FileNotFoundError:
        return True
