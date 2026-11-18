"""Persistent ETL lifecycle, snapshot isolation and immutable laboratory datasets."""

import io
import json
import os
import sqlite3

import polars as pl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from studio.api import app
from studio.connector_secrets import decrypt
from studio.dataset_paths import dataset_path
from studio.db import Record, session
from studio.etl_execution import execute
from studio.source_directories import source_root
from studio.worker import process_one, recover

client = TestClient(app)


@pytest.fixture(autouse=True)
def workspace(monkeypatch):
    with session() as db:
        db.execute(delete(Record))
    monkeypatch.setattr('studio.etl_execution.controlled_execute', execute)
    from datascript_fixture_test import execute_template

    monkeypatch.setattr('studio.datascripts.execution.execute', execute_template)


def created(path, body):
    response = client.post('/api/v1' + path, json=body)
    assert response.status_code == 201, response.text
    return response.json()


def source(
    project,
    name='source.csv',
    content=b'id,x,y\n1,10,20\n2,20,40\n3,30,60\n4,40,80\n5,50,100\n6,60,120\n',
):
    path = source_root() / project['id'] / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return {'path': str(path.relative_to(source_root())), 'name': name}


def materialize_source(project, connector, params):
    from datascript_fixture_test import template_script

    script = template_script(
        client,
        project['id'],
        'Source dataset',
        {'connectorId': connector['id'], **params},
    )
    response = client.post(
        f'/api/v1/datascripts/{script["id"]}/runs',
        json={'revision': script['revision']},
    )
    assert response.status_code == 202, response.text
    completed = finish(response.json())
    assert completed['status'] == 'completed', completed
    return client.get(
        f'/api/v1/project-datasets/{completed["result"]["projectDatasetId"]}'
    ).json()


def setup():
    project = created('/projects', {'name': 'ETL project'})
    path = source_root() / project['id'] / 'source.sqlite'
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path) as database:
        database.execute('CREATE TABLE data (id INTEGER, x INTEGER, y INTEGER)')
        database.executemany(
            'INSERT INTO data VALUES (?, ?, ?)',
            [(i, i * 10, i * 20) for i in range(1, 7)],
        )
    upload = {'path': str(path.relative_to(source_root()))}
    connector = created(
        f'/projects/{project["id"]}/connectors',
        {
            'name': 'SQLite source',
            'kind': 'sqlite',
            'configuration': {'path': upload['path']},
        },
    )
    dataset = materialize_source(project, connector, {'query': 'SELECT * FROM data'})
    upload['id'] = dataset['id']
    node = {
        'id': 'source',
        'operation': 'extract',
        'parameters': {'datasetId': dataset['id']},
    }
    etl = created(
        f'/projects/{project["id"]}/etls',
        {'name': 'Résumé Sales', 'definition': {'nodes': [node], 'output': 'source'}},
    )
    return project, upload, connector, etl


def submit(etl, endpoint='runs', node=None):
    response = client.post(
        f'/api/v1/etls/{etl["id"]}/{endpoint}',
        json={
            'etl': {key: etl[key] for key in ['name', 'description', 'definition']},
            'nodeId': node,
        },
    )
    assert response.status_code == 202, response.text
    return response.json()


def finish(job):
    kind = os.environ.get('STUDIO_WORKER_ROLE')
    with session() as db:
        record = db.get(Record, job['id'])
        os.environ['STUDIO_WORKER_ROLE'] = (
            'preview' if record.kind == 'etl-preview' else 'main'
        )
    try:
        assert process_one()
    finally:
        if kind is None:
            os.environ.pop('STUDIO_WORKER_ROLE', None)
        else:
            os.environ['STUDIO_WORKER_ROLE'] = kind
    return client.get(f'/api/v1/jobs/{job["id"]}').json()


def test_run_preview_rerun_and_laboratory_pinning():
    project, _, _, etl = setup()
    assert etl['filename'] == 'resume-sales-data.parquet'
    preview = finish(submit(etl, 'previews', 'source'))
    assert len(preview['result']['rows']) == 5
    first = finish(submit(etl))
    assert first['status'] == 'completed', first
    dataset = first['result']
    lab = created(
        f'/projects/{project["id"]}/laboratories',
        {
            'name': 'Pinned dataset',
            'datasetId': dataset['id'],
            'targetVariable': 'y',
            'problem': 'regression',
            'validationMethod': 'KFold',
            'cvFolds': 2,
            'metrics': ['RMSE'],
        },
    )
    etl['name'] = 'New name'
    second = finish(submit(etl))
    assert second['result']['id'] != dataset['id']
    assert second['result']['name'] == 'resume-sales-data.parquet'
    assert (
        client.get(f'/api/v1/laboratories/{lab["id"]}').json()['datasetId']
        == dataset['id']
    )
    assert dataset_path({'id': dataset['id']}) == dataset_path(dataset)
    assert (
        client.get(f'/api/v1/datasets/{dataset["id"]}/download').content[:4] == b'PAR1'
    )
    assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 204
    assert dataset_path(dataset).is_file()
    retained = client.get(f'/api/v1/project-datasets/{etl["outputDatasetId"]}').json()
    assert retained['origin'] == 'independent'
    assert retained['source'] == {}
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 204


def test_snapshot_active_run_and_failure_keep_previous_result():
    _, _, _, etl = setup()
    first = finish(submit(etl))['result']
    queued = submit(etl)
    response = client.post(
        f'/api/v1/etls/{etl["id"]}/runs',
        json={'etl': {key: etl[key] for key in ['name', 'description', 'definition']}},
    )
    assert response.status_code == 409
    body = {key: etl[key] for key in ['name', 'description', 'definition']}
    body['definition']['nodes'].append(
        {'id': 'bad', 'operation': 'select', 'parameters': {'columns': ['missing']}}
    )
    body['definition']['edges'] = [
        {'id': 'edge', 'source': 'source', 'target': 'bad', 'port': 'input'}
    ]
    body['definition']['output'] = 'bad'
    assert client.put(f'/api/v1/etls/{etl["id"]}', json=body).status_code == 200
    assert finish(queued)['status'] == 'completed'
    latest = client.get(f'/api/v1/etls/{etl["id"]}').json()['latestDatasetId']
    etl['definition'] = body['definition']
    failed = finish(submit(etl))
    assert failed['status'] == 'failed'
    assert client.get(f'/api/v1/etls/{etl["id"]}').json()['latestDatasetId'] == latest
    assert dataset_path(first).exists()


def test_encrypted_secret_updates_and_job_redaction():
    project = created('/projects', {'name': 'Credentials'})
    connector = created(
        f'/projects/{project["id"]}/connectors',
        {
            'name': 'Private database',
            'kind': 'postgresql',
            'configuration': {
                'host': 'db',
                'port': '5432',
                'user': 'user',
                'database': 'data',
            },
            'secrets': {'password': 'very-private'},
        },
    )
    assert 'very-private' not in json.dumps(connector)
    with session() as db:
        record = db.get(Record, connector['id'])
        assert 'very-private' not in json.dumps(record.data)
        assert decrypt(record.data)['password'] == 'very-private'
    update = client.put(
        f'/api/v1/connectors/{connector["id"]}',
        json={
            'name': 'Renamed database',
            'kind': 'postgresql',
            'configuration': connector['configuration'],
        },
    )
    assert update.json()['configuredSecrets'] == ['password']
    job = client.post(f'/api/v1/connectors/{connector["id"]}/tests').json()
    assert 'connectors' not in job
    assert 'encryptedSecrets' not in client.get(f'/api/v1/jobs/{job["id"]}').text
    assert 'very-private' not in client.get('/api/v1/projects').text


def test_project_boundaries_and_deletion_dependencies():
    project, upload, connector, etl = setup()
    other = created('/projects', {'name': 'Other project'})
    payload = {key: etl[key] for key in ['name', 'description', 'definition']}
    assert (
        client.post(f'/api/v1/projects/{other["id"]}/etls', json=payload).status_code
        == 422
    )
    assert client.delete(f'/api/v1/records/{connector["id"]}').status_code == 409
    assert client.delete(f'/api/v1/records/{upload["id"]}').status_code == 409
    result = finish(submit(etl))['result']
    lab = {
        'name': 'Invalid project',
        'datasetId': result['id'],
        'targetVariable': 'y',
        'problem': 'regression',
        'validationMethod': 'KFold',
        'cvFolds': 2,
        'metrics': ['RMSE'],
    }
    assert (
        client.post(
            f'/api/v1/projects/{other["id"]}/laboratories', json=lab
        ).status_code
        == 422
    )
    job = submit(etl)
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 409
    with session() as db:
        record = db.get(Record, job['id'])
        record.data = {**record.data, 'status': 'running'}
    recover()
    assert client.get(f'/api/v1/jobs/{job["id"]}').json()['status'] == 'interrupted'


def test_sqlite_connector_reused_with_different_queries(tmp_path):
    project = created('/projects', {'name': 'SQLite'})
    path = tmp_path / 'test.db'
    with sqlite3.connect(path) as connection:
        connection.execute('CREATE TABLE data (id INTEGER, value INTEGER)')
        connection.executemany(
            'INSERT INTO data VALUES (?, ?)', [(1, 10), (2, 20), (3, 30)]
        )
    upload = source(project, 'test.db', path.read_bytes())
    connector = created(
        f'/projects/{project["id"]}/connectors',
        {
            'name': 'SQLite database',
            'kind': 'sqlite',
            'configuration': {'path': upload['path']},
        },
    )
    nodes = [
        {
            'id': name,
            'operation': 'extract',
            'parameters': {
                'datasetId': materialize_source(project, connector, {'query': query})[
                    'id'
                ]
            },
        }
        for name, query in [
            ('left', 'SELECT * FROM data WHERE id < 3'),
            ('right', 'SELECT * FROM data WHERE id > 1'),
        ]
    ]
    nodes.append(
        {
            'id': 'join',
            'operation': 'join',
            'parameters': {'leftOn': ['id'], 'rightOn': ['id']},
        }
    )
    edges = [
        {'id': name, 'source': name, 'target': 'join', 'port': name}
        for name in ['left', 'right']
    ]
    etl = created(
        f'/projects/{project["id"]}/etls',
        {
            'name': 'SQLite join',
            'definition': {'nodes': nodes, 'edges': edges, 'output': 'join'},
        },
    )
    result = finish(submit(etl, 'previews', 'join'))
    assert result['status'] == 'completed', result
    assert result['result']['rows'][0]['id'] == 2
    assert len(result['result']['rows']) == 1


def test_empty_output_downloadable_but_not_trainable():
    project, _, _, etl = setup()
    etl['definition']['nodes'].append(
        {
            'id': 'empty',
            'operation': 'filter',
            'parameters': {'predicate': {'literal': False}},
        }
    )
    etl['definition']['edges'] = [
        {'id': 'edge', 'source': 'source', 'target': 'empty', 'port': 'input'}
    ]
    etl['definition']['output'] = 'empty'
    result = finish(submit(etl))['result']
    assert result['rows'] == 0
    assert client.get(f'/api/v1/datasets/{result["id"]}/download').status_code == 200
    response = client.post(
        f'/api/v1/projects/{project["id"]}/laboratories',
        json={
            'name': 'Empty lab',
            'datasetId': result['id'],
            'targetVariable': 'y',
            'problem': 'regression',
            'validationMethod': 'KFold',
            'metrics': ['RMSE'],
        },
    )
    assert response.status_code == 422


def test_parquet_source_roundtrip():
    project, _, connector, etl = setup()
    buffer = io.BytesIO()
    pl.DataFrame({'x': [1, 2]}).write_parquet(buffer)
    from dataset_fixture_test import materialize

    version = materialize(client, project, 'data.parquet', buffer.getvalue())
    dataset = {'id': version['projectDatasetId']}
    etl['definition']['nodes'][0]['parameters'] = {'datasetId': dataset['id']}
    assert finish(submit(etl))['result']['rows'] == 2


def test_drafts_roundtrip_and_incomplete_run_rejected():
    project = created('/projects', {'name': 'Drafts'})
    etl = created(
        f'/projects/{project["id"]}/etls',
        {
            'name': 'Incomplete draft',
            'definition': {
                'nodes': [
                    {'id': 'draft', 'operation': 'join', 'position': {'x': 17, 'y': 42}}
                ]
            },
        },
    )
    restored = client.get(f'/api/v1/etls/{etl["id"]}').json()
    assert restored['definition']['nodes'][0]['position'] == {'x': 17.0, 'y': 42.0}
    response = client.post(
        f'/api/v1/etls/{etl["id"]}/runs',
        json={'etl': {key: etl[key] for key in ['name', 'description', 'definition']}},
    )
    assert response.status_code == 422
    assert client.get(f'/api/v1/etls/{etl["id"]}/runs').json() == []


def test_preview_aggregation_uses_all_source_rows():
    _, _, _, etl = setup()
    etl['definition']['nodes'].append(
        {
            'id': 'count',
            'operation': 'aggregate',
            'parameters': {
                'aggregations': [
                    {'column': 'id', 'function': 'count', 'alias': 'count'}
                ]
            },
        }
    )
    etl['definition']['edges'] = [
        {'id': 'edge', 'source': 'source', 'target': 'count', 'port': 'input'}
    ]
    etl['definition']['output'] = 'count'
    result = finish(submit(etl, 'previews', 'count'))
    assert result['result']['rows'] == [{'count': 6}]


def test_publication_failure_preserves_last_result(monkeypatch):
    _, _, _, etl = setup()
    previous = finish(submit(etl))['result']
    job = submit(etl)
    monkeypatch.setattr(
        'studio.project_datasets.insert_record',
        lambda *_: (_ for _ in ()).throw(ValueError('Publication failed')),
    )
    failed = finish(job)
    assert failed['status'] == 'failed'
    assert (
        client.get(f'/api/v1/etls/{etl["id"]}').json()['latestDatasetId']
        == previous['id']
    )
    assert dataset_path(previous).is_file()
    with session() as db:
        assert not any(
            record.data.get('provenance', {}).get('runId') == job['id']
            for record in db.query(Record).filter_by(kind='dataset')
        )


def test_actual_subprocess_and_timeout(monkeypatch):
    from importlib import reload

    from studio import etl_execution

    reload(etl_execution)
    _, _, _, etl = setup()
    result = finish(submit(etl))
    assert result['status'] == 'completed', result
    monkeypatch.setenv('ETL_TIMEOUT_SECONDS', '0')
    failed = finish(submit(etl))
    assert failed['status'] == 'failed' and 'timeout' in failed['error']
    monkeypatch.setenv('ETL_TIMEOUT_SECONDS', '300')
    assert finish(submit(etl))['status'] == 'completed'


def test_public_source_upload_removed():
    project = created('/projects', {'name': 'External sources'})
    response = client.post(
        f'/api/v1/projects/{project["id"]}/source-files',
        files={'file': ('large.csv', b'x\n1\n')},
    )
    assert response.status_code == 404


def test_missing_secret_key_fails_job_without_stopping_worker():
    project = created('/projects', {'name': 'Invalid encrypted credentials'})
    connector = created(
        f'/projects/{project["id"]}/connectors',
        {
            'name': 'Unavailable database',
            'kind': 'postgresql',
            'configuration': {
                'host': 'host',
                'port': '5432',
                'user': 'user',
                'database': 'db',
            },
            'secrets': {'password': 'password'},
        },
    )
    job = client.post(f'/api/v1/connectors/{connector["id"]}/tests').json()
    with session() as db:
        record = db.get(Record, job['id'])
        snapshot = record.data['connectors'][connector['id']]
        record.data = {
            **record.data,
            'connectors': {
                connector['id']: {**snapshot, 'encryptedSecrets': 'invalid'}
            },
        }
    failed = finish(job)
    assert failed['status'] == 'failed'
    assert 'could not be decrypted' in failed['error']
    assert not process_one()


def test_incomplete_parameters_rejected_before_queueing():
    _, _, _, etl = setup()
    etl['definition']['nodes'][0]['parameters'].pop('datasetId')
    response = client.post(
        f'/api/v1/etls/{etl["id"]}/runs',
        json={'etl': {key: etl[key] for key in ['name', 'description', 'definition']}},
    )
    assert response.status_code == 422
    assert 'datasetId' in response.text
    assert client.get(f'/api/v1/etls/{etl["id"]}/runs').json() == []


def test_two_simultaneous_submissions_create_one_active_run():
    from concurrent.futures import ThreadPoolExecutor

    _, _, _, etl = setup()
    body = {'etl': {key: etl[key] for key in ['name', 'description', 'definition']}}
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(
                lambda _: client.post(f'/api/v1/etls/{etl["id"]}/runs', json=body),
                range(2),
            )
        )
    assert sorted(response.status_code for response in responses) == [202, 409]
    assert len(client.get(f'/api/v1/etls/{etl["id"]}/runs').json()) == 1


def test_generated_dataset_supports_target_validation_and_training_after_rerun():
    project, _, _, etl = setup()
    first = finish(submit(etl))['result']
    lab = created(
        f'/projects/{project["id"]}/laboratories',
        {
            'name': 'Generated target',
            'datasetId': first['id'],
            'targetVariable': 'y',
            'problem': 'regression',
            'validationMethod': 'KFold',
            'cvFolds': 2,
            'metrics': ['RMSE'],
        },
    )
    finish(submit(etl))
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/experiments',
        json={
            'modelAlgorithm': 'LinearRegression',
            'features': ['x'],
            'targetTransform': 'Log1pTarget',
        },
    )
    assert response.status_code == 202, response.text
    result = finish(response.json())
    assert result['status'] == 'completed', result
    assert (
        client.get(f'/api/v1/laboratories/{lab["id"]}').json()['datasetId']
        == first['id']
    )
    finish(submit(etl))
    assert (
        client.get(f'/api/v1/laboratories/{lab["id"]}').json()['datasetId']
        == first['id']
    )


def test_schema_endpoint_is_read_only_project_scoped_and_partial(monkeypatch):
    from studio.etl_execution import execute

    monkeypatch.setattr('studio.etl_api.controlled_execute', execute)
    project, upload, _, etl = setup()
    saved = client.get(f'/api/v1/etls/{etl["id"]}').json()
    definition = etl['definition']
    definition['nodes'].append(
        {'id': 'draft', 'operation': 'select', 'configured': False}
    )
    definition['edges'].append({'id': 'link', 'source': 'source', 'target': 'draft'})
    result = client.post(f'/api/v1/etls/{etl["id"]}/schemas', json=definition)
    assert result.status_code == 200, result.text
    assert result.json()['nodes']['draft']['inputs'][0]['columns']
    assert result.json()['nodes']['draft']['issue']
    assert client.get(f'/api/v1/etls/{etl["id"]}').json() == saved
    assert client.get(f'/api/v1/etls/{etl["id"]}/runs').json() == []
    with session() as db:
        version = db.get(Record, upload['id'])
        version.data = {**version.data, 'currentVersionId': None, 'partitions': []}
    result = client.post(f'/api/v1/etls/{etl["id"]}/schemas', json=definition).json()
    assert result['nodes']['source']['issue'] == 'Dataset has no ready partition'
    assert result['inputVersions'] == {}
    other = created('/projects', {'name': 'Other schemas'})
    foreign = created(f'/projects/{other["id"]}/etls', {'name': 'Foreign ETL'})
    assert (
        client.post(
            f'/api/v1/etls/{foreign["id"]}/schemas', json=definition
        ).status_code
        == 422
    )
    assert client.get(f'/api/v1/projects/{project["id"]}/etls').status_code == 200


def test_schema_actual_subprocess_and_timeout(monkeypatch):
    _, _, _, etl = setup()
    path = f'/api/v1/etls/{etl["id"]}/schemas'
    response = client.post(path, json=etl['definition'])
    assert response.status_code == 200, response.text
    assert response.json()['nodes']['source']['output']
    monkeypatch.setenv('ETL_TIMEOUT_SECONDS', '0')
    response = client.post(path, json=etl['definition'])
    assert response.status_code == 504
    assert 'timeout' in response.text


def test_unconfigured_nodes_roundtrip_but_cannot_execute():
    _, _, _, etl = setup()
    etl['definition']['nodes'][0]['configured'] = False
    body = {key: etl[key] for key in ['name', 'description', 'definition']}
    saved = client.put(f'/api/v1/etls/{etl["id"]}', json=body)
    assert saved.json()['definition']['nodes'][0]['configured'] is False
    for endpoint in ['previews', 'runs']:
        response = client.post(
            f'/api/v1/etls/{etl["id"]}/{endpoint}',
            json={'etl': body, 'nodeId': 'source'},
        )
        assert response.status_code == 422


def test_missing_schema_source_does_not_discard_valid_branch(monkeypatch):
    monkeypatch.setattr('studio.etl_api.controlled_execute', execute)
    _, _, _, etl = setup()
    definition = etl['definition']
    definition['nodes'].append(
        {
            'id': 'missing',
            'operation': 'extract',
            'parameters': {'datasetId': 'deleted'},
        }
    )
    response = client.post(f'/api/v1/etls/{etl["id"]}/schemas', json=definition)
    assert response.status_code == 200, response.text
    assert response.json()['nodes']['source']['output']
    assert (
        response.json()['nodes']['missing']['issue']
        == 'Dataset or current version unavailable'
    )
