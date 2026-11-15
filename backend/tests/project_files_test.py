"""Persistent uploads, transaction cleanup and explicit broker authorization."""

from io import BytesIO

import polars as pl
import pytest
from datascript_fixture_test import editable, template_script
from etl_workspace_test import client, created, finish
from etl_workspace_test import workspace as workspace
from fastapi import UploadFile
from studio import project_files
from studio.datascripts.broker import read
from studio.db import Record, engine, session
from studio.deletion import delete_record


def upload(project, name='data.csv', content=b'x,y\n1,2\n'):
    response = client.post(
        f'/api/v1/projects/{project["id"]}/files/upload',
        files={'file': (name, content)},
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.parametrize(
    'name', ['data.CSV', 'arbitrary.bin', 'no-extension', '../escape.html', 'same.txt']
)
def test_roundtrip_duplicates_and_persistence(name):
    project = created('/projects', {'name': 'Files'})
    content = bytes(range(256))
    first = upload(project, name, content)
    second = upload(project, name, b'other')
    assert first['id'] != second['id']
    assert first['name'] == name and first['size'] == len(content)
    engine.dispose()
    response = client.get(f'/api/v1/files/{first["id"]}/download')
    assert response.content == content
    assert response.headers['content-disposition'].startswith('attachment;')
    assert response.headers['content-type'] == 'application/octet-stream'
    assert response.headers['x-content-type-options'] == 'nosniff'
    assert len(client.get(f'/api/v1/projects/{project["id"]}/files').json()) == 2
    assert client.delete(f'/api/v1/records/{first["id"]}').status_code == 204
    assert project_files.file_path(second['id']).exists()
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 204
    assert not project_files.file_path(second['id']).exists()


def test_limits_interruptions_and_upload_rollback(monkeypatch):
    project = created('/projects', {'name': 'Limits'})
    root = project_files.DATA_DIR / 'project-files'
    before = set(root.glob('*'))
    monkeypatch.setattr(project_files, 'MAX_FILE_BYTES', 4)
    upload(project, 'four', b'1234')
    before = set(root.glob('*'))
    response = client.post(
        f'/api/v1/projects/{project["id"]}/files/upload',
        files={'file': ('five', b'12345')},
    )
    assert response.status_code == 413
    assert set(root.glob('*')) == before

    class Interrupted(BytesIO):
        def read(self, size):
            raise OSError('Transfer interrupted')

    with pytest.raises(OSError):
        project_files.upload(
            project['id'], UploadFile(filename='broken', file=Interrupted())
        )
    assert set(root.glob('*')) == before
    real_insert = project_files.insert

    def reject(db, *args):
        result = real_insert(db, *args)
        from sqlalchemy import event

        event.listen(
            db,
            'before_commit',
            lambda _: (_ for _ in ()).throw(RuntimeError('Rollback')),
        )
        return result

    monkeypatch.setattr(project_files, 'insert', reject)
    with pytest.raises(RuntimeError):
        project_files.upload(
            project['id'], UploadFile(filename='rollback', file=BytesIO(b'a'))
        )
    assert set(root.glob('*')) == before


def test_project_isolation_snapshot_protection_and_rerun():
    project = created('/projects', {'name': 'Files'})
    file = upload(project)
    other = created('/projects', {'name': 'Other'})
    source = {'mode': 'file', 'source': {'fileId': file['id']}}
    assert (
        client.post(
            f'/api/v1/projects/{other["id"]}/datascript-template', json=source
        ).status_code
        == 422
    )
    script = template_script(client, project['id'], 'Read file', source)
    assert client.delete(f'/api/v1/records/{file["id"]}').status_code == 409
    run = client.post(
        f'/api/v1/datascripts/{script["id"]}/runs', json={'revision': 1}
    ).json()
    with session() as db:
        job = db.get(Record, run['id']).data
    for params in [{'path': '/etc/passwd'}, {'format': 'csv'}]:
        with pytest.raises(ValueError):
            read(
                job,
                {
                    'connection': 'source',
                    'method': 'project_file',
                    'parameters': params,
                },
            )
    with pytest.raises(ValueError, match='not associated'):
        read(job, {'connection': 'missing', 'method': 'project_file', 'parameters': {}})
    saved = client.put(
        f'/api/v1/datascripts/{script["id"]}', json={**editable(script), 'files': {}}
    ).json()
    assert client.delete(f'/api/v1/records/{file["id"]}').status_code == 409
    assert finish(run)['result']['preview'] == [{'x': 1, 'y': 2}]
    saved = client.put(
        f'/api/v1/datascripts/{script["id"]}',
        json={**editable(saved), 'files': {'source': file['id']}},
    ).json()
    run = client.post(
        f'/api/v1/datascripts/{script["id"]}/runs', json={'revision': saved['revision']}
    ).json()
    assert finish(run)['result']['rows'] == 1
    assert project_files.file_path(file['id']).exists()


def test_deletion_rollback_retains_bytes():
    project = created('/projects', {'name': 'Rollback'})
    file = upload(project)
    with pytest.raises(RuntimeError), session() as db:
        delete_record(db, project['id'])
        assert project_files.file_path(file['id']).exists()
        raise RuntimeError('Abort deletion')
    assert client.get(f'/api/v1/files/{file["id"]}/download').status_code == 200


@pytest.mark.parametrize('format', ['csv', 'parquet', 'excel'])
def test_read_formats_and_options(format):
    project = created('/projects', {'name': 'Readers'})
    buffer = BytesIO()
    options = {}
    if format == 'csv':
        buffer.write(b'ignore\nvalue;other\n1;2\n3;4\n')
        options = {'separator': ';', 'skipRows': 1}
        name = 'DATA.CSV'
    elif format == 'parquet':
        pl.DataFrame({'value': [1, 3], 'other': [2, 4]}).write_parquet(buffer)
        name = 'data.parquet'
    else:
        from openpyxl import Workbook

        workbook = Workbook()
        workbook.active.append(['ignore'])
        sheet = workbook.create_sheet('Numbers')
        for row in [['skip'], ['value', 'other'], [1, 2], [3, 4]]:
            sheet.append(row)
        workbook.save(buffer)
        options = {'sheet': 'Numbers', 'skipRows': 1}
        name = 'data.XLSX'
    file = upload(project, name, buffer.getvalue())
    script = template_script(
        client,
        project['id'],
        'Read file',
        {'mode': 'file', 'source': {'fileId': file['id'], **options}},
    )
    run = client.post(
        f'/api/v1/datascripts/{script["id"]}/runs', json={'revision': 1}
    ).json()
    assert finish(run)['result']['preview'] == [
        {'value': 1, 'other': 2},
        {'value': 3, 'other': 4},
    ]


@pytest.mark.parametrize('parameter', ['path', 'format'])
def test_template_rejects_file_identity_overrides(parameter):
    project = created('/projects', {'name': 'File template'})
    file = upload(project)
    response = client.post(
        f'/api/v1/projects/{project["id"]}/datascript-template',
        json={
            'mode': 'file',
            'source': {'fileId': file['id'], parameter: 'override'},
        },
    )
    assert response.status_code == 422
    assert 'cannot be overridden' in response.text
