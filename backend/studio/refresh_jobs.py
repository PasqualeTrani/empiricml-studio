"""Submit ready DAG nodes, sharing only equivalent in-flight work."""

from uuid import uuid4

from studio.browser_inputs import browser_connector
from studio.db import insert, update
from studio.deployments import fingerprint
from studio.etls import etl_output
from studio.project_datasets import output_snapshot, refresh_dataset
from studio.records import records, require

ACTIVE = {'queued', 'running'}


def output_busy(db, dataset_id):
    kinds = ['etl-run', 'dataset-refresh', 'deployment-inference']
    return any(
        (r.data.get('output') or {}).get('projectDatasetId') == dataset_id
        and r.data.get('status') in ACTIVE
        for kind in kinds
        for r in records(db, kind)
    )


def shared_job(db, kind, signature):
    return next(
        (
            r
            for r in records(db, kind)
            if r.data.get('refreshSignature') == signature
            and r.data['status'] in ACTIVE
        ),
        None,
    )


def waiting(job):
    return {'status': 'running', 'jobId': job['id']}


def source_node(db, config, inputs):
    if inputs:
        return {'status': 'completed', 'versionId': next(iter(inputs.values()))['id']}
    connector = require(db, config['source']['connectorId'], 'connector')
    if browser_connector(connector.data):
        dataset = require(db, config['id'], 'project-dataset')
        version = require(db, dataset.data.get('currentVersionId'), 'dataset')
        return {
            'status': 'completed',
            'versionId': version.id,
            'uploadedAt': version.data['createdAt'],
        }
    return None


def source_job(db, config):
    connector = require(db, config['source']['connectorId'], 'connector')
    signature = fingerprint({'configuration': config, 'connector': connector.data})
    shared = shared_job(db, 'dataset-refresh', signature)
    if shared:
        return shared.data
    if output_busy(db, config['id']):
        return None
    job = refresh_dataset(db, config['id'])
    db.flush()
    update(require(db, job['id']), configuration=config, refreshSignature=signature)
    return job


def node_output(db, node):
    config = node['configuration']
    if node['kind'] == 'etl':
        return etl_output(db, require(db, node['resourceId']))
    if node['kind'] == 'inference':
        return output_snapshot(db, require(db, config['outputDatasetId']).data)
    return None


def calculation_job(db, node, inputs):
    config, kind = node['configuration'], node['kind']
    identifier = node['resourceId']
    job_kind = 'etl-run' if kind == 'etl' else 'deployment-' + kind
    signature = fingerprint(
        {
            'configuration': config,
            'inputs': {k: v['id'] for k, v in inputs.items()},
            'modelId': node.get('modelId'),
        }
    )
    shared = shared_job(db, job_kind, signature)
    if shared:
        return shared.data
    record = require(db, identifier)
    output_id = record.data.get('outputDatasetId')
    if kind != 'training' and output_id and output_busy(db, output_id):
        return None
    if kind == 'training' and any(
        r.data['status'] in ACTIVE for r in records(db, job_kind, identifier)
    ):
        return None
    return insert(
        db,
        job_kind,
        {
            'configuration': config,
            'name': config['name'],
            'projectId': config['projectId'],
            'datasets': inputs,
            'inputVersions': {key: value['id'] for key, value in inputs.items()},
            'modelId': node.get('modelId'),
            'modelVersionId': uuid4().hex if kind == 'training' else None,
            'output': node_output(db, node),
            'connectors': {},
            'status': 'queued',
            'error': None,
            'result': None,
            'refreshSignature': signature,
        },
        identifier,
    )


def submit_node(db, cycle, node, completed):
    inputs = {
        cycle['graph']['nodes'][key]['resourceId']: require(
            db, completed[key]['versionId'], 'dataset'
        ).data
        for key in node['dependencies']
    }
    if node['kind'] == 'source':
        state = source_node(db, node['configuration'], inputs)
        if state:
            return state
        job = source_job(db, node['configuration'])
    else:
        job = calculation_job(db, node, inputs)
    if job is None:
        return None
    db.flush()
    update(require(db, job['id']), cycleId=cycle['id'])
    return waiting(job)
