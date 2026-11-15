"""Manual refresh isolation, dependency protection and independent preview ownership."""

import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest
from datascript_fixture_test import editable
from etl_workspace_test import client, created, finish, setup, submit
from etl_workspace_test import workspace as workspace
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, Record, session, update
from studio.source_directories import source_root
from studio.worker import process_one, recover


def refresh(identifier):
    script = client.get(
        f'/api/v1/datascripts/{detail(identifier)["source"]["datascriptId"]}'
    ).json()
    response = client.post(
        f'/api/v1/datascripts/{script["id"]}/runs',
        json={'revision': script['revision']},
    )
    assert response.status_code == 202, response.text
    return response.json()


def detail(identifier):
    return client.get(f'/api/v1/project-datasets/{identifier}').json()


def test_refresh_success_failure_snapshot_and_external_source_independence():
    project, source, connector, etl = setup()
    original = detail(source['id'])['currentVersion']
    queued_etl = submit(etl)
    path = source_root() / source['path']
    with sqlite3.connect(path) as database:
        database.execute('DELETE FROM data')
        database.execute('INSERT INTO data VALUES (9, 90, 180)')
    queued_refresh = refresh(source['id'])
    assert (
        client.post(
            f'/api/v1/datascripts/{detail(source["id"])["source"]["datascriptId"]}/runs',
            json={'revision': 1},
        ).status_code
        == 409
    )
    assert finish(queued_etl)['result']['rows'] == 6
    assert finish(queued_refresh)['result']['rows'] == 1
    current = detail(source['id'])['currentVersion']
    assert current['id'] != original['id']
    assert current['id'] in current['path']
    assert dataset_path(original).exists()
    assert finish(submit(etl))['result']['rows'] == 1
    path.unlink()
    assert finish(refresh(source['id']))['status'] == 'failed'
    assert detail(source['id'])['currentVersionId'] == current['id']
    assert finish(submit(etl, 'previews', 'source'))['result']['rows'][0]['id'] == 9
    assert finish(submit(etl))['status'] == 'completed'
    assert (
        len(client.get(f'/api/v1/project-datasets/{source["id"]}/versions').json()) == 2
    )
    assert client.delete(f'/api/v1/records/{connector["id"]}').status_code == 409
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 204


def test_first_failure_not_selectable_and_interruption_cleans_partial_output():
    project, source, connector, etl = setup()
    from datascript_fixture_test import template_script

    script = template_script(
        client,
        project['id'],
        'Missing source',
        {
            'connectorId': connector['id'],
            'query': 'SELECT * FROM missing',
        },
    )
    job = client.post(
        f'/api/v1/datascripts/{script["id"]}/runs', json={'revision': 1}
    ).json()
    script = client.get(f'/api/v1/datascripts/{script["id"]}').json()
    dataset = detail(script['outputDatasetId'])
    assert dataset['currentVersionId'] is None
    assert finish(dataset['operation'])['status'] == 'failed'
    etl['definition']['nodes'][0]['parameters'] = {'datasetId': dataset['id']}
    assert (
        client.post(
            f'/api/v1/etls/{etl["id"]}/runs',
            json={
                'etl': {key: etl[key] for key in ['name', 'description', 'definition']}
            },
        ).status_code
        == 422
    )
    previous = detail(source['id'])['currentVersionId']
    job = refresh(source['id'])
    with session() as db:
        record = db.get(Record, job['id'])
        path = DATA_DIR / record.data['output']['path']
        path.parent.mkdir(parents=True)
        path.with_suffix('.partial').write_bytes(b'partial')
        update(record, status='running')
    recover()
    assert not path.parent.exists()
    assert detail(source['id'])['currentVersionId'] == previous
    assert detail(source['id'])['operation']['status'] == 'interrupted'


def test_concurrent_refreshes_only_enqueue_once():
    _, source, _, _ = setup()
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(
                lambda _: client.post(
                    f'/api/v1/datascripts/{detail(source["id"])["source"]["datascriptId"]}/runs',
                    json={'revision': 1},
                ),
                range(2),
            )
        )
    assert sorted(response.status_code for response in responses) == [202, 409]


def test_preview_worker_does_not_claim_or_recover_main_jobs(monkeypatch):
    _, _, _, etl = setup()
    run = submit(etl)
    preview = submit(etl, 'previews', 'source')
    with session() as db:
        update(db.get(Record, run['id']), status='running')
    monkeypatch.setenv('STUDIO_WORKER_ROLE', 'preview')
    recover()
    assert client.get(f'/api/v1/jobs/{run["id"]}').json()['status'] == 'running'
    assert process_one()
    assert client.get(f'/api/v1/jobs/{preview["id"]}').json()['status'] == 'completed'
    assert not process_one()
    monkeypatch.setenv('STUDIO_WORKER_ROLE', 'main')
    recover()
    assert client.get(f'/api/v1/jobs/{run["id"]}').json()['status'] == 'interrupted'


def test_etl_chain_has_one_output_dataset_and_protects_active_snapshots():
    project, _, _, etl = setup()
    first = finish(submit(etl))['result']
    derived = first['projectDatasetId']
    second = created(
        f'/projects/{project["id"]}/etls',
        {
            'name': 'Downstream',
            'definition': {
                'nodes': [
                    {
                        'id': 'source',
                        'operation': 'extract',
                        'parameters': {'datasetId': derived},
                    }
                ],
                'output': 'source',
            },
        },
    )
    queued = submit(second)
    assert client.delete(f'/api/v1/records/{derived}').status_code == 409
    assert finish(queued)['result']['rows'] == 6
    assert finish(submit(etl))['result']['projectDatasetId'] == derived
    datasets = client.get(f'/api/v1/projects/{project["id"]}/datasets').json()
    assert len(datasets) == 3
    assert len(client.get(f'/api/v1/project-datasets/{derived}/versions').json()) == 2


def test_source_configuration_required_format_and_project_ownership():
    _, _, connector, _ = setup()
    other = created('/projects', {'name': 'Other project'})
    response = client.post(
        f'/api/v1/projects/{other["id"]}/datascript-template',
        json={
            'connectorId': connector['id'],
            'path': 'source.csv',
            'format': 'csv',
        },
    )
    assert response.status_code == 422
    response = client.post(
        f'/api/v1/projects/{connector["projectId"]}/datascript-template',
        json={
            'connectorId': connector['id'],
            'path': 'source.csv',
        },
    )
    assert response.status_code == 422


def test_source_browser_confines_paths_and_project_deletion_preserves_sources(tmp_path):
    project, source, _, _ = setup()
    path = source_root() / source['path']
    outside = tmp_path / 'outside'
    outside.mkdir()
    (source_root() / 'escape').symlink_to(outside)
    assert client.get('/api/v1/source-directories?path=../').status_code == 422
    assert client.get('/api/v1/source-directories?path=escape').status_code == 422
    assert 'escape' not in [
        entry['name']
        for entry in client.get('/api/v1/source-directories').json()['entries']
    ]
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 204
    assert path.is_file()


@pytest.mark.parametrize(
    'kind,port',
    [
        ('postgresql', '5432'),
        ('mysql', '3306'),
        ('sqlserver', '1433'),
        ('oracle', '1521'),
        ('redshift', '5439'),
    ],
)
def test_database_fields_and_encoded_credentials(kind, port, monkeypatch):
    import polars as pl
    from studio.connector_secrets import encrypt
    from studio.connectors import SqlConnector
    from studio.etl_schemas import SqlExtract

    calls = []
    monkeypatch.setattr(
        pl,
        'read_database_uri',
        lambda query, uri, **_: calls.append(uri) or pl.DataFrame({'x': [1]}),
    )
    config = {
        'host': 'db',
        'port': port,
        'user': 'user@host',
        'service' if kind == 'oracle' else 'database': 'name/value',
    }
    SqlConnector(
        {
            'kind': kind,
            'configuration': config,
            'encryptedSecrets': encrypt({'password': 'p@ss:/?'}),
        }
    ).load_data(SqlExtract(query='SELECT 1'))
    assert 'user%40host:p%40ss%3A%2F%3F@db:' in calls[0]
    assert calls[0].endswith('/name%2Fvalue')


def test_renaming_keeps_storage_keys_and_versions_until_dataset_deletion():
    project, source, _, etl = setup()
    dataset = detail(source['id'])
    original = dataset['currentVersion']
    response = client.put(
        f'/api/v1/datascripts/{dataset["source"]["datascriptId"]}',
        json={
            **editable(
                client.get(
                    f'/api/v1/datascripts/{dataset["source"]["datascriptId"]}'
                ).json()
            ),
            'name': 'Renamed dataset',
            'description': 'New metadata',
        },
    )
    assert response.status_code == 200
    updated = finish(refresh(source['id']))['result']
    assert dataset_path(updated).parents[2] == dataset_path(original).parents[2]
    assert dataset_path(original).is_file()
    assert client.delete(f'/api/v1/records/{original["id"]}').status_code == 409
    assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 204
    assert client.delete(f'/api/v1/records/{source["id"]}').status_code == 204
    assert not dataset_path(original).exists()
    assert not dataset_path(updated).exists()


def test_required_s3_keys_and_removed_session_tokens():
    project = created('/projects', {'name': 'S3 configuration'})
    body = {
        'name': 'Cloud source',
        'kind': 's3',
        'configuration': {
            'bucket': 'example-bucket',
            'region': 'eu-west-1',
            'prefix': 'allowed',
        },
        'secrets': {'accessKeyId': 'test-id', 'secretAccessKey': 'test-secret'},
    }
    connector = created(f'/projects/{project["id"]}/connectors', body)
    assert connector['configuredSecrets'] == ['accessKeyId', 'secretAccessKey']
    body['secrets']['sessionToken'] = 'unsupported'
    assert (
        client.post(
            f'/api/v1/projects/{project["id"]}/connectors', json=body
        ).status_code
        == 422
    )
    body['secrets'] = {'accessKeyId': 'test-id'}
    assert (
        client.post(
            f'/api/v1/projects/{project["id"]}/connectors', json=body
        ).status_code
        == 422
    )


def test_generic_oracle_uses_service_name_and_requires_valid_port():
    project = created('/projects', {'name': 'Generic SQL'})
    body = {
        'name': 'Oracle database',
        'kind': 'sql',
        'configuration': {
            'dialect': 'oracle',
            'host': 'host',
            'port': '1521',
            'user': 'user',
            'service': 'service',
        },
        'secrets': {'password': 'password'},
    }
    created(f'/projects/{project["id"]}/connectors', body)
    for port in ['0', '65536', 'port']:
        body['configuration']['port'] = port
        assert (
            client.post(
                f'/api/v1/projects/{project["id"]}/connectors', json=body
            ).status_code
            == 422
        )


def test_local_connector_is_removed():
    project = created('/projects', {'name': 'Local configuration'})
    response = client.post(
        f'/api/v1/projects/{project["id"]}/connectors',
        json={'name': 'Missing directory', 'kind': 'local'},
    )
    assert response.status_code == 422


@pytest.mark.parametrize('count', [0, 3, 5, 12])
def test_persisted_preview_is_limited_without_truncating_parquet(count):
    import polars as pl
    from studio.etl_execution import materialize_output

    values = list(range(count))
    result = materialize_output(
        pl.DataFrame({'value': values}, schema={'value': pl.Int64}).lazy(),
        {
            'id': 'run',
            'configuration': {'id': 'etl', 'projectId': 'project'},
            'output': {'path': 'preview/data.parquet', 'projectDatasetId': 'dataset'},
        },
        'etl-run',
    )
    assert result['rows'] == count
    assert result['preview'] == [{'value': value} for value in values[:5]]
    assert pl.read_parquet(DATA_DIR / result['path'])['value'].to_list() == values
    assert result['columns'] == [{'name': 'value', 'type': 'Int64'}]


def test_historical_previews_are_capped_without_rewriting_metadata_or_files():
    import polars as pl

    project, source, _, _ = setup()
    current = detail(source['id'])['currentVersion']
    historical = [{'id': value} for value in range(20)]
    with session() as db:
        update(db.get(Record, current['id']), preview=historical)
    path = dataset_path(current)
    before = path.read_bytes()
    versions = client.get(f'/api/v1/project-datasets/{source["id"]}/versions').json()
    assert (
        client.get(f'/api/v1/datasets/{current["id"]}').json()['preview']
        == historical[:5]
    )
    assert client.get('/api/v1/datasets').json()[0]['preview'] == historical[:5]
    assert versions[0]['preview'] == historical[:5]
    assert detail(source['id'])['currentVersion']['preview'] == historical[:5]
    listed = client.get(f'/api/v1/projects/{project["id"]}/datasets').json()
    assert listed[0]['currentVersion']['preview'] == historical[:5]
    with session() as db:
        assert db.get(Record, current['id']).data['preview'] == historical
    download = client.get(f'/api/v1/datasets/{current["id"]}/download')
    assert download.content == before == path.read_bytes()
    assert pl.read_parquet(path).height == current['rows']
