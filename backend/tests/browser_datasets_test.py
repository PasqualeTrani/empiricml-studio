"""Browser-selected local files become isolated, immutable refresh inputs."""

import json
from uuid import uuid4

import pytest
from etl_workspace_test import client, created, finish
from etl_workspace_test import workspace as workspace
from studio.db import DATA_DIR, Record, session, update
from studio.worker import recover


def browser_source():
    project = created('/projects', {'name': 'Browser files'})
    folder_id = uuid4().hex
    connector = created(
        f'/projects/{project["id"]}/connectors',
        {
            'name': 'My computer folder',
            'kind': 'local',
            'configuration': {
                'location': 'browser',
                'directory': 'Research',
                'directoryId': folder_id,
            },
        },
    )
    body = {
        'name': 'Selected local file',
        'source': {
            'connectorId': connector['id'],
            'directoryId': folder_id,
            'path': 'subfolder/data.csv',
            'format': 'csv',
        },
    }
    return project, connector, body


def create_local(project, body, content=b'x,y\n1,2\n'):
    return client.post(
        f'/api/v1/projects/{project["id"]}/datasets/local',
        data={'configuration': json.dumps(body)},
        files={'file': ('data.csv', content, 'text/csv')},
    )


def local_refresh(dataset, source, content=b'x,y\n3,4\n5,6\n'):
    return client.post(
        f'/api/v1/project-datasets/{dataset["id"]}/refreshes/local',
        data={'source': json.dumps(source)},
        files={'file': ('data.csv', content, 'text/csv')},
    )


def test_local_selection_materializes_and_refreshes_with_new_browser_bytes():
    project, connector, body = browser_source()
    response = create_local(project, body)
    assert response.status_code == 201, response.text
    dataset = response.json()
    first_job = finish(dataset['operation'])
    assert first_job['result']['preview'] == [{'x': 1, 'y': 2}]
    assert 'localInput' not in first_job
    assert not list((DATA_DIR / 'local-inputs').glob('*'))
    refresh = local_refresh(dataset, body['source'])
    assert refresh.status_code == 202, refresh.text
    assert local_refresh(dataset, body['source']).status_code == 409
    assert finish(refresh.json())['result']['rows'] == 2
    versions = client.get(f'/api/v1/project-datasets/{dataset["id"]}/versions').json()
    assert len(versions) == 2
    assert versions[0]['preview'] == [{'x': 1, 'y': 2}]
    assert not list((DATA_DIR / 'local-inputs').glob('*'))


@pytest.mark.parametrize(
    'path', ['../data.csv', '/data.csv', 'sub/../../data.csv', 'C:\\data.csv']
)
def test_local_selection_rejects_paths_outside_the_chosen_folder(path):
    project, connector, body = browser_source()
    body['source']['path'] = path
    assert create_local(project, body).status_code == 422
    assert client.get(f'/api/v1/projects/{project["id"]}/datasets').json() == []
    assert not list((DATA_DIR / 'local-inputs').glob('*'))


def test_missing_file_stale_folder_and_foreign_connector_are_rejected():
    project, connector, body = browser_source()
    assert (
        client.post(f'/api/v1/projects/{project["id"]}/datasets', json=body).status_code
        == 422
    )
    body['source']['directoryId'] = uuid4().hex
    assert create_local(project, body).status_code == 422
    body['source']['directoryId'] = connector['configuration']['directoryId']
    other = created('/projects', {'name': 'Other project'})
    assert create_local(other, body).status_code == 422


def test_failed_and_interrupted_refreshes_preserve_previous_version_and_clean_input():
    project, connector, body = browser_source()
    dataset = create_local(project, body).json()
    original = finish(dataset['operation'])['result']['id']
    bad = local_refresh(dataset, body['source'], b'').json()
    assert finish(bad)['status'] == 'failed'
    queued = local_refresh(dataset, body['source']).json()
    with session() as db:
        update(db.get(Record, queued['id']), status='running')
    recover()
    assert (
        client.get(f'/api/v1/project-datasets/{dataset["id"]}').json()[
            'currentVersionId'
        ]
        == original
    )
    assert not list((DATA_DIR / 'local-inputs').glob('*'))


def test_upload_limit_and_stale_source_leave_no_job_or_input(monkeypatch):
    from studio import browser_inputs

    project, connector, body = browser_source()
    monkeypatch.setattr(browser_inputs, 'MAX_LOCAL_FILE_BYTES', 4)
    assert create_local(project, body).status_code == 413
    assert not list((DATA_DIR / 'local-inputs').glob('*'))
    monkeypatch.setattr(browser_inputs, 'MAX_LOCAL_FILE_BYTES', 256 * 1024 * 1024)
    dataset = create_local(project, body).json()
    finish(dataset['operation'])
    changed = {**body, 'source': {**body['source'], 'path': 'replacement.csv'}}
    assert (
        client.put(
            f'/api/v1/project-datasets/{dataset["id"]}', json=changed
        ).status_code
        == 200
    )
    assert local_refresh(dataset, body['source']).status_code == 422
    assert not list((DATA_DIR / 'local-inputs').glob('*'))


@pytest.mark.parametrize('format', ['parquet', 'excel'])
def test_browser_file_formats_materialize(format):
    from io import BytesIO

    import polars as pl

    project, connector, body = browser_source()
    body['source']['format'] = format
    data = BytesIO()
    frame = pl.DataFrame({'x': [1, 2], 'y': [3, 4]})
    if format == 'parquet':
        frame.write_parquet(data)
    else:
        from openpyxl import Workbook

        workbook = Workbook()
        sheet = workbook.active
        sheet.append(['x', 'y'])
        sheet.append([1, 3])
        sheet.append([2, 4])
        workbook.save(data)
    dataset = create_local(project, body, data.getvalue()).json()
    job = finish(dataset['operation'])
    assert job['status'] == 'completed', job
    assert job['result']['rows'] == 2
