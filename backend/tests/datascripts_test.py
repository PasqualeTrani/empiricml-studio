"""Datascript revision, snapshot, publication and deletion contracts."""

from concurrent.futures import ThreadPoolExecutor

import polars as pl
import pytest
from datascript_fixture_test import editable, ready_environment
from etl_workspace_test import client, created, finish, setup
from etl_workspace_test import workspace as workspace
from studio.datascripts.validation import validate
from studio.db import Record, session, update
from studio.etl_execution import materialize_output
from studio.worker import recover


def script():
    project = created('/projects', {'name': 'Script project'})
    ready_environment(project['id'])
    return created(f'/projects/{project["id"]}/datascripts', {'name': 'Numbers'})


def submit(item):
    return client.post(
        f'/api/v1/datascripts/{item["id"]}/runs', json={'revision': item['revision']}
    )


def result_frame(monkeypatch, frame):
    monkeypatch.setattr(
        'studio.datascripts.execution.execute',
        lambda job: materialize_output(frame.lazy(), job, 'datascript-run'),
    )


@pytest.mark.parametrize(
    'code,message',
    [
        ('x = 1', 'main'),
        ('async def main():\n    pass', 'synchronous'),
        ('def main(x=1):\n    pass', 'arguments'),
        ('def main(*args):\n    pass', 'arguments'),
        ('def main(**kwargs):\n    pass', 'arguments'),
        ('def main(*, x=1):\n    pass', 'arguments'),
        ('def main(:', 'syntax'),
        ('def main():\n    pass\ndef main():\n    pass', 'exactly one'),
    ],
)
def test_static_contract_errors(code, message):
    with pytest.raises(ValueError, match=message):
        validate(code)


def test_static_validation_never_executes_module(tmp_path):
    marker = tmp_path / 'marker'
    code = f'from pathlib import Path\nPath({str(marker)!r}).touch()\nVALUE = 3\ndef helper():\n    return VALUE\ndef main():\n    return helper()'
    validate(code)
    response = client.post('/api/v1/datascript-code/validate', json={'code': code})
    assert response.json() == {'error': None}
    assert not marker.exists()


def test_snapshot_revision_concurrency_and_last_start(monkeypatch):
    item = script()
    assert item['lastStartedAt'] is None
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: submit(item), range(2)))
    assert sorted(r.status_code for r in responses) == [202, 409]
    job = next(r.json() for r in responses if r.status_code == 202)
    original = item['code']
    changed = {
        **editable(item),
        'code': 'def main():\n    raise RuntimeError("new draft")',
    }
    saved = client.put(f'/api/v1/datascripts/{item["id"]}', json=changed)
    assert saved.status_code == 200
    assert (
        client.put(f'/api/v1/datascripts/{item["id"]}', json=changed).status_code == 409
    )
    assert submit(item).status_code == 409
    with session() as db:
        snapshot = db.get(Record, job['id']).data
        assert snapshot['configuration']['code'] == original
        assert snapshot['environmentVersion'] == 'fixture-version'
    result_frame(monkeypatch, pl.DataFrame({'x': [1]}))
    assert finish(job)['status'] == 'completed'
    detail = client.get(f'/api/v1/datascripts/{item["id"]}').json()
    assert detail['lastStartedAt']
    assert detail['code'] == changed['code']
    summary = client.get(f'/api/v1/projects/{item["projectId"]}/datascripts').json()[0]
    assert (
        not {'code', 'connections', 'files', 'source', 'lastTemplate'} & summary.keys()
    )
    runs = client.get(f'/api/v1/datascripts/{item["id"]}/runs').json()
    assert not {'code', 'configuration', 'connectors', 'logs'} & runs[0].keys()


def test_empty_output_failure_and_interruption_preserve_versions(monkeypatch):
    item = script()
    result_frame(monkeypatch, pl.DataFrame(schema={'x': pl.Int64}))
    original = finish(submit(item).json())['result']
    assert original['rows'] == 0
    assert original['columns'] == [{'name': 'x', 'type': 'Int64'}]
    result_frame(monkeypatch, pl.DataFrame())
    failed = finish(submit(item).json())
    assert failed['status'] == 'failed'
    assert 'schema' in failed['error']
    job = submit(item).json()
    with session() as db:
        update(db.get(Record, job['id']), status='running')
    recover()
    dataset = client.get(
        f'/api/v1/project-datasets/{original["projectDatasetId"]}'
    ).json()
    assert dataset['currentVersionId'] == original['id']
    assert dataset['operation']['status'] == 'interrupted'
    assert (
        len(client.get(f'/api/v1/project-datasets/{dataset["id"]}/versions').json())
        == 1
    )


def test_atomic_publication_rollback(monkeypatch):
    item = script()
    result_frame(monkeypatch, pl.DataFrame({'x': [1]}))
    original = finish(submit(item).json())['result']
    from studio import etl_execution

    real_update = etl_execution.update

    def reject(record, **values):
        if values.get('status') == 'completed':
            raise RuntimeError('Publication failed')
        return real_update(record, **values)

    monkeypatch.setattr(etl_execution, 'update', reject)
    failed = finish(submit(item).json())
    assert failed['status'] == 'failed'
    dataset = client.get(
        f'/api/v1/project-datasets/{original["projectDatasetId"]}'
    ).json()
    assert dataset['currentVersionId'] == original['id']
    assert (
        len(client.get(f'/api/v1/project-datasets/{dataset["id"]}/versions').json())
        == 1
    )


def test_delete_producer_retains_dataset_and_historical_provenance():
    _, source, connector, _ = setup()
    dataset = client.get(f'/api/v1/project-datasets/{source["id"]}').json()
    identifier = dataset['source']['datascriptId']
    item = client.get(f'/api/v1/datascripts/{identifier}').json()
    queued = submit(item).json()
    assert client.delete(f'/api/v1/records/{identifier}').status_code == 409
    finish(queued)
    assert client.delete(f'/api/v1/records/{identifier}').status_code == 204
    detached = client.get(f'/api/v1/project-datasets/{source["id"]}').json()
    assert detached['origin'] == 'independent'
    assert detached['source'] == {}
    assert detached['currentVersion']['provenance']['datascriptId'] == identifier
    assert client.delete(f'/api/v1/records/{connector["id"]}').status_code == 204


def test_deleting_unused_dataset_recreates_destination(monkeypatch):
    item = script()
    result_frame(monkeypatch, pl.DataFrame({'x': [1]}))
    first = finish(submit(item).json())['result']
    identifier = first['projectDatasetId']
    queued = submit(item).json()
    assert client.delete(f'/api/v1/records/{identifier}').status_code == 409
    finish(queued)
    assert client.delete(f'/api/v1/records/{identifier}').status_code == 204
    assert (
        client.get(f'/api/v1/datascripts/{item["id"]}').json()['outputDatasetId']
        is None
    )
    assert finish(submit(item).json())['result']['projectDatasetId'] != identifier


def test_unready_environment_and_removed_endpoints():
    project = created('/projects', {'name': 'Not ready'})
    item = created(f'/projects/{project["id"]}/datascripts', {'name': 'Script'})
    response = submit(item)
    assert response.status_code == 409
    assert 'environment' in response.text
    assert client.get(f'/api/v1/projects/{project["id"]}/datasets').json() == []
    assert (
        client.post(f'/api/v1/projects/{project["id"]}/datasets', json={}).status_code
        == 405
    )
    assert client.post('/api/v1/project-datasets/missing/refreshes').status_code == 404


def test_connection_aliases_project_ownership_and_snapshots():
    _, source, connector, _ = setup()
    item = script()
    body = {**editable(item), 'connections': {'foreign': connector['id']}}
    assert client.put(f'/api/v1/datascripts/{item["id"]}', json=body).status_code == 422
    dataset = client.get(f'/api/v1/project-datasets/{source["id"]}').json()
    item = client.get(f'/api/v1/datascripts/{dataset["source"]["datascriptId"]}').json()
    job = submit(item).json()
    public = client.get(f'/api/v1/datascript-runs/{job["id"]}').json()
    assert not {'connectors', 'projectFiles', 'configuration'} & public.keys()
    assert public['code'] == item['code']
    assert client.delete(f'/api/v1/records/{connector["id"]}').status_code == 409
