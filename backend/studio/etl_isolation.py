"""Trusted bridge to the container manager via a private, bounded filesystem queue."""

import json
import os
import shutil
import time
from copy import deepcopy
from uuid import uuid4

from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR
from studio.etl_graph import graph_order


def has_custom(definition):
    return any(node['operation'] == 'custom_function' for node in definition['nodes'])


def selected_graph(job, kind):
    definition = deepcopy(job['configuration']['definition'])
    if kind == 'etl-schemas':
        return definition
    order, _, disconnected = graph_order(
        definition, job.get('nodeId') if kind == 'etl-preview' else None
    )
    if kind == 'etl-run' and disconnected:
        raise ValueError(f'edges: disconnected nodes: {", ".join(disconnected)}')
    definition['nodes'] = [node for node in definition['nodes'] if node['id'] in order]
    definition['edges'] = [
        edge for edge in definition['edges'] if edge['target'] in order
    ]
    return definition


def prepare_request(job, kind, directory, timeout):
    definition = selected_graph(job, kind)
    inputs = directory / 'inputs'
    inputs.mkdir(parents=True)
    output = directory / 'output'
    output.mkdir(mode=0o777)
    output.chmod(0o777)
    snapshots = {}
    for node in definition['nodes']:
        if node['operation'] != 'extract':
            continue
        key = (
            node['id']
            if node['id'] in job['datasets']
            else node['parameters'].get('datasetId')
        )
        record = job['datasets'].get(key)
        if record is None or key in snapshots:
            continue
        filename = f'{len(snapshots)}.parquet'
        shutil.copyfile(dataset_path(record), inputs / filename)
        (inputs / filename).chmod(0o444)
        snapshots[key] = {'id': record['id'], 'path': filename}
    models = deepcopy(job.get('models', {}))
    for index, (node_id, selected) in enumerate(models.items()):
        filename = f'model-{index}.joblib'
        if kind != 'etl-schemas':
            shutil.copyfile(DATA_DIR / selected['artifact'], inputs / filename)
            (inputs / filename).chmod(0o444)
        selected['artifact'] = filename
    payload = {
        'definition': definition,
        'datasets': snapshots,
        'models': models,
        'issues': job.get('issues', {}),
        'kind': kind,
        'nodeId': job.get('nodeId'),
    }
    (inputs / 'request.json').write_text(json.dumps(payload))
    (inputs / 'request.json').chmod(0o444)
    inputs.chmod(0o755)
    request = {'expires': time.time() + timeout, 'jobId': job['id']}
    temporary = directory / 'pending.json'
    temporary.write_text(json.dumps(request))
    (directory / 'lease').touch()
    temporary.replace(directory / 'ready.json')


def isolated_execute(job, kind):
    timeout = int(os.environ.get('ETL_TIMEOUT_SECONDS', '300'))
    lane = 'run' if kind == 'etl-run' else 'preview'
    directory = DATA_DIR / 'etl-isolation' / lane / uuid4().hex
    complete = False
    try:
        prepare_request(job, kind, directory, timeout)
        response = await_response(directory, kind, timeout)
        payload = json.loads(response.read_text())
        complete = True
        if 'error' in payload:
            raise ValueError(payload['error'])
        return publish_result(job, kind, directory, payload['result'])
    finally:
        if directory.exists():
            if complete or not any(
                (directory / name).exists() for name in ('ready.json', 'running.json')
            ):
                shutil.rmtree(directory)
            else:
                # The manager owns cancellation and removes the whole container first.
                (directory / 'cancel').touch()


def await_response(directory, kind, timeout):
    deadline = time.monotonic() + timeout
    response = directory / 'response.json'
    while not response.exists():
        (directory / 'lease').touch()
        if time.monotonic() >= deadline:
            raise TimeoutError('Isolated ETL operation exceeded the configured timeout')
        if kind != 'etl-schemas':
            name = 'worker' if kind == 'etl-run' else 'preview-worker'
            (DATA_DIR / f'{name}.heartbeat').touch()
        time.sleep(0.1)
    return response


def publish_result(job, kind, directory, result):
    if kind == 'etl-run':
        from studio.etl_execution import controlled_execute

        path = directory / 'output' / 'result.parquet'
        if path.is_symlink() or not path.is_file():
            raise ValueError('Isolated output is not a regular Parquet file')
        return controlled_execute({**job, 'isolatedOutput': str(path)}, 'etl-publish')
    if kind == 'etl-preview':
        _, _, result['disconnected'] = graph_order(
            job['configuration']['definition'], job['nodeId']
        )
    return result


def cancel_job_requests(job_id):
    for lane in ('preview', 'run'):
        root = DATA_DIR / 'etl-isolation' / lane
        for metadata in [*root.glob('*/ready.json'), *root.glob('*/running.json')]:
            try:
                if json.loads(metadata.read_text()).get('jobId') == job_id:
                    (metadata.parent / 'cancel').touch()
            except FileNotFoundError:
                continue
