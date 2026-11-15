"""End-to-end private broker execution against disposable Docker test volumes."""

import os
import sqlite3

import pytest
from fastapi.testclient import TestClient
from studio.api import app
from studio.db import session
from studio.records import records
from studio.source_directories import source_root
from studio.worker import process_one

pytestmark = pytest.mark.skipif(
    os.environ.get('STUDIO_ETL_CONTAINER_TESTS') != '1',
    reason='Requires the isolated notebook/Datascript container runner',
)
client = TestClient(app)


def test_real_broker_multiple_connections_and_immutable_output():
    with session() as db:
        project = next(
            r.data['projectId']
            for r in records(db, 'project-environment')
            if r.data['activeVersion']
        )
    path = source_root() / 'source.sqlite'
    with sqlite3.connect(path) as database:
        database.execute('CREATE TABLE values_table (value INTEGER)')
        database.execute('INSERT INTO values_table VALUES (7)')
    sql = client.post(
        f'/api/v1/projects/{project}/connectors',
        json={
            'name': 'SQL fixture',
            'kind': 'sqlite',
            'configuration': {'path': 'source.sqlite'},
        },
    )
    assert sql.status_code == 201, sql.text
    local = client.post(
        f'/api/v1/projects/{project}/files/upload',
        files={'file': ('numbers.csv', b'value\n9\n')},
    )
    assert local.status_code == 201, local.text
    code = """from studio_datascript import read_sql, read_project_file
import polars as pl
def main():
    database = read_sql('database', 'SELECT value FROM values_table')
    file = read_project_file('local')
    try:
        read_project_file('missing')
        raise AssertionError('Unassociated file was readable')
    except ValueError as error:
        assert 'not associated' in str(error)
    return pl.concat([database, file])
"""
    response = client.post(
        f'/api/v1/projects/{project}/datascripts',
        json={
            'name': 'Broker integration',
            'code': code,
            'connections': {'database': sql.json()['id']},
            'files': {'local': local.json()['id']},
        },
    )
    assert response.status_code == 201, response.text
    item = response.json()
    run = client.post(
        f'/api/v1/datascripts/{item["id"]}/runs',
        json={'revision': 1},
    )
    assert run.status_code == 202, run.text
    assert process_one()
    result = client.get(f'/api/v1/datascript-runs/{run.json()["id"]}').json()
    assert result['status'] == 'completed', result
    assert result['result']['preview'] == [{'value': 7}, {'value': 9}]
    assert result['result']['provenance']['datascriptId'] == item['id']
    assert result['result']['provenance']['environmentVersion']

    second = client.post(f'/api/v1/datascripts/{item["id"]}/runs', json={'revision': 1})
    assert second.status_code == 202
    assert process_one()
    assert (
        client.get(f'/api/v1/datascript-runs/{second.json()["id"]}').json()['result'][
            'preview'
        ]
        == result['result']['preview']
    )


@pytest.mark.parametrize('format', ['csv', 'parquet', 'excel'])
def test_real_persistent_formats_and_errors(format):
    from io import BytesIO

    import polars as pl

    with session() as db:
        project = next(
            r.data['projectId']
            for r in records(db, 'project-environment')
            if r.data['activeVersion']
        )
    data = BytesIO()
    extension = {'csv': 'csv', 'parquet': 'parquet', 'excel': 'xlsx'}[format]
    if format == 'csv':
        data.write(b'value\n42\n')
    elif format == 'parquet':
        pl.DataFrame({'value': [42]}).write_parquet(data)
    else:
        from openpyxl import Workbook

        workbook = Workbook()
        workbook.active.append(['value'])
        workbook.active.append([42])
        workbook.save(data)
    uploaded = client.post(
        f'/api/v1/projects/{project}/files/upload',
        files={'file': (f'input.{extension}', data.getvalue())},
    ).json()
    template = client.post(
        f'/api/v1/projects/{project}/datascript-template',
        json={'mode': 'file', 'source': {'fileId': uploaded['id']}},
    ).json()
    item = client.post(
        f'/api/v1/projects/{project}/datascripts',
        json={'name': 'Reader integration', **template},
    ).json()
    for _ in range(2):
        run = client.post(
            f'/api/v1/datascripts/{item["id"]}/runs',
            json={'revision': item['revision']},
        ).json()
        assert process_one()
        result = client.get(f'/api/v1/datascript-runs/{run["id"]}').json()
        assert result['status'] == 'completed', result
        assert result['result']['preview'] == [{'value': 42}]
    previous = result['result']['id']
    if format == 'excel':
        item['code'] = (
            "from studio_datascript import read_project_file\ndef main():\n    return read_project_file('source', sheet='Missing')"
        )
    else:
        corrupt = client.post(
            f'/api/v1/projects/{project}/files/upload',
            files={'file': (f'corrupt.{extension}', b'')},
        ).json()
        item['files'] = {'source': corrupt['id']}
    body = {
        key: item[key]
        for key in (
            'name',
            'description',
            'code',
            'files',
            'connections',
            'mode',
            'source',
            'lastTemplate',
            'revision',
        )
    }
    item = client.put(f'/api/v1/datascripts/{item["id"]}', json=body).json()
    run = client.post(
        f'/api/v1/datascripts/{item["id"]}/runs', json={'revision': item['revision']}
    ).json()
    assert process_one()
    assert (
        client.get(f'/api/v1/datascript-runs/{run["id"]}').json()['status'] == 'failed'
    )
    assert (
        client.get(
            f'/api/v1/project-datasets/{result["result"]["projectDatasetId"]}'
        ).json()['currentVersionId']
        == previous
    )
