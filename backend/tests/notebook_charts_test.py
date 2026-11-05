"""Notebook charts retain full, immutable results without publishing ETL datasets."""

import polars as pl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from studio.api import app
from studio.db import DATA_DIR, Record, insert, session, update
from studio.etl_execution import process_etl
from studio.notebook_query import execute_query
from studio.notebook_schemas import ChartConfiguration
from studio.notebook_worker import recover as recover_notebook
from studio.records import records
from studio.worker import recover, worker_kinds

client = TestClient(app)


@pytest.fixture(autouse=True)
def workspace():
    with session() as db:
        db.execute(delete(Record))


def config(kind='trend', **values):
    return ChartConfiguration(kind=kind, x='x', y=['y'], **values).model_dump()


def seed():
    with session() as db:
        project = insert(db, 'project', {'name': 'Charts'})
        notebook = insert(
            db,
            'diagram',
            {
                'title': 'Notebook',
                'projectId': project['id'],
                'revision': 1,
                'definition': {'version': 1, 'shapes': [], 'connections': []},
            },
            project['id'],
        )
        dataset = insert(
            db,
            'project-dataset',
            {
                'name': 'Source',
                'projectId': project['id'],
                'source': {},
                'currentVersionId': None,
            },
            project['id'],
        )
        version = insert(
            db,
            'dataset',
            {'path': f'{dataset["id"]}.parquet', 'projectId': project['id']},
            dataset['id'],
        )
        pl.DataFrame({'x': range(12), 'y': range(20, 32)}).write_parquet(
            DATA_DIR / version['path']
        )
        db.flush()
        update(db.get(Record, dataset['id']), currentVersionId=version['id'])
    definition = {
        'version': 2,
        'nodes': [
            {
                'id': 'source',
                'operation': 'extract',
                'parameters': {'datasetId': dataset['id']},
            }
        ],
        'edges': [],
        'output': 'source',
    }
    return notebook, dataset, version, definition


def submit(notebook, definition, chart=None, route='charts'):
    body = {'definition': definition, 'chart': chart or config()}
    if route == 'previews':
        body = {'definition': definition, 'nodeId': 'source'}
    if route == 'schemas':
        body = definition
    response = client.post(f'/api/v1/diagrams/{notebook["id"]}/{route}', json=body)
    assert response.status_code == 202, response.text
    return response.json()


def complete(job):
    with session() as db:
        record = db.get(Record, job['id'])
        values, kind = record.data, record.kind
    process_etl(values, kind)
    return client.get(f'/api/v1/jobs/{job["id"]}').json()


def asset_for(notebook, job):
    identifier = job['result']['snapshotId']
    response = client.get(f'/api/v1/diagrams/{notebook["id"]}/charts/{identifier}')
    assert response.status_code == 200, response.text
    return response.json()


def shape(asset):
    return {
        'id': 'chart',
        'kind': 'chart',
        'x': 0,
        'y': 0,
        'width': 560,
        'height': 420,
        'snapshotId': asset['id'],
    }


def test_full_output_is_static_and_regenerates_current_versions_without_resources():
    notebook, dataset, version, definition = seed()
    job = submit(notebook, definition)
    with session() as db:
        newer = insert(db, 'dataset', {'path': 'newer.parquet'}, dataset['id'])
        pl.DataFrame({'x': [99], 'y': [123]}).write_parquet(DATA_DIR / 'newer.parquet')
        update(db.get(Record, dataset['id']), currentVersionId=newer['id'])
    first = asset_for(notebook, complete(job))
    assert first['inputVersions'] == {dataset['id']: version['id']}
    assert first['snapshot']['observations'] == 12
    second = asset_for(notebook, complete(submit(notebook, definition)))
    assert second['inputVersions'] == {dataset['id']: newer['id']}
    assert second['snapshot']['observations'] == 1
    assert first == asset_for(notebook, client.get(f'/api/v1/jobs/{job["id"]}').json())
    with session() as db:
        assert len(records(db, 'project-dataset')) == 1
        assert not records(db, 'etl')
        assert len(records(db, 'dataset')) == 2
    assert client.delete(f'/api/v1/records/{dataset["id"]}').status_code == 204
    assert asset_for(notebook, client.get(f'/api/v1/jobs/{job["id"]}').json()) == first
    assert (
        client.post(
            f'/api/v1/diagrams/{notebook["id"]}/charts',
            json={'definition': definition, 'chart': config()},
        ).status_code
        == 404
    )


def test_notebook_copy_owns_assets_and_survives_original_deletion():
    notebook, _, _, definition = seed()
    asset = asset_for(notebook, complete(submit(notebook, definition)))
    canvas = {'version': 2, 'shapes': [shape(asset)], 'connections': []}
    saved = client.put(
        f'/api/v1/diagrams/{notebook["id"]}',
        json={'title': 'With chart', 'definition': canvas, 'revision': 1},
    )
    assert saved.status_code == 200, saved.text
    assert (
        client.put(
            f'/api/v1/diagrams/{notebook["id"]}',
            json={'title': 'Conflict', 'definition': canvas, 'revision': 1},
        ).status_code
        == 409
    )
    copy = client.post(
        f'/api/v1/diagrams/{notebook["id"]}/copies',
        json={'title': 'Copy', 'definition': canvas},
    )
    assert copy.status_code == 201, copy.text
    copied = copy.json()
    copied_id = copied['definition']['shapes'][0]['snapshotId']
    assert copied_id != asset['id']
    assert (
        client.get(f'/api/v1/diagrams/{copied["id"]}').json()['definition']
        == copied['definition']
    )
    assert (
        client.get(f'/api/v1/diagrams/{copied["id"]}/charts/{asset["id"]}').status_code
        == 404
    )
    assert client.delete(f'/api/v1/records/{notebook["id"]}').status_code == 204
    copied_asset = client.get(
        f'/api/v1/diagrams/{copied["id"]}/charts/{copied_id}'
    ).json()
    assert copied_asset['snapshot']['path'] != asset['snapshot']['path']
    assert not (DATA_DIR / asset['snapshot']['path']).exists()
    image = client.get(f'/api/v1/diagrams/{copied["id"]}/charts/{copied_id}/image')
    assert image.status_code == 200
    assert image.content.startswith(b'\x89PNG')
    with session() as db:
        assert db.get(Record, asset['id']) is None


def test_sources_and_notebook_protected_while_jobs_active_and_recovery_is_owned(
    monkeypatch,
):
    notebook, dataset, _, definition = seed()
    job = submit(notebook, definition)
    for identifier in [dataset['id'], notebook['id']]:
        assert client.delete(f'/api/v1/records/{identifier}').status_code == 409
    preview = submit(notebook, definition, route='previews')
    schemas = submit(notebook, definition, route='schemas')
    with session() as db:
        for item in [job, preview, schemas]:
            update(db.get(Record, item['id']), status='running')
    monkeypatch.setenv('STUDIO_WORKER_ROLE', 'preview')
    assert 'notebook-run' not in worker_kinds()
    assert {'notebook-preview', 'notebook-schemas'} <= set(worker_kinds())
    recover()
    assert client.get(f'/api/v1/jobs/{preview["id"]}').json()['status'] == 'interrupted'
    assert client.get(f'/api/v1/jobs/{schemas["id"]}').json()['status'] == 'interrupted'
    assert client.get(f'/api/v1/jobs/{job["id"]}').json()['status'] == 'running'
    monkeypatch.delenv('STUDIO_WORKER_ROLE')
    assert 'notebook-run' not in worker_kinds()
    recover_notebook()
    assert client.get(f'/api/v1/jobs/{job["id"]}').json()['status'] == 'interrupted'


def test_schema_and_preview_jobs_do_not_save_graphs():
    notebook, _, _, definition = seed()
    assert (
        complete(submit(notebook, definition, route='schemas'))['result']['nodes'][
            'source'
        ]['output'][0]['name']
        == 'x'
    )
    assert (
        len(complete(submit(notebook, definition, route='previews'))['result']['rows'])
        == 5
    )
    assert (
        client.get(f'/api/v1/diagrams/{notebook["id"]}').json()['definition']['version']
        == 1
    )


def test_foreign_sources_assets_and_invalid_versions_rejected():
    notebook, _, _, definition = seed()
    other, _, _, _ = seed()
    assert (
        client.post(
            f'/api/v1/diagrams/{other["id"]}/charts',
            json={'definition': definition, 'chart': config()},
        ).status_code
        == 422
    )
    asset = asset_for(notebook, complete(submit(notebook, definition)))
    for version, owner in [(1, notebook), (2, other)]:
        response = client.put(
            f'/api/v1/diagrams/{owner["id"]}',
            json={
                'title': 'Invalid',
                'revision': 1,
                'definition': {'version': version, 'shapes': [shape(asset)]},
            },
        )
        assert response.status_code in {404, 422}


@pytest.mark.parametrize('kind', ['trend', 'bar', 'scatter', 'histogram', 'table'])
def test_all_five_chart_kinds_roundtrip(kind):
    notebook, _, _, definition = seed()
    definition['layout'] = {'flowOrigins': {'source': {'x': -48, 'y': 24}}}
    definition['annotations'] = {'shapes': [], 'connections': []}
    chart = config(kind, columns=['y', 'x'])
    asset = asset_for(notebook, complete(submit(notebook, definition, chart)))
    assert asset['chart'] == chart
    assert asset['definition']['layout'] == definition['layout']
    assert asset['definition']['annotations'] == definition['annotations']
    if kind == 'table':
        assert asset['snapshot']['columns'] == ['y', 'x']
        assert asset['snapshot']['rowCount'] == 12
    else:
        assert asset['snapshot']['observations'] == 12
        assert asset['snapshot']['type'] == 'png'


def test_failed_generation_does_not_replace_canvas_or_publish_asset(monkeypatch):
    notebook, _, _, definition = seed()
    job = submit(notebook, definition)

    def timeout(*_):
        raise TimeoutError('ETL operation exceeded the configured timeout')

    monkeypatch.setattr('studio.notebook_execution.supervised_execute', timeout)
    failed = complete(job)
    assert failed['status'] == 'failed'
    assert 'timeout' in failed['error']
    assert (
        client.get(f'/api/v1/diagrams/{notebook["id"]}').json()['definition']
        == notebook['definition']
    )
    with session() as db:
        assert not records(db, 'notebook-chart')


def test_pivot_preparation_keeps_explicit_columns_and_all_rows():
    notebook, _, version, definition = seed()
    pl.DataFrame(
        {'x': [1, 1, 2, 2], 'group': ['a', 'b', 'a', 'b'], 'y': [10, 20, 30, 40]}
    ).write_parquet(DATA_DIR / version['path'])
    definition['nodes'].append(
        {
            'id': 'pivot',
            'operation': 'pivot',
            'parameters': {
                'on': 'group',
                'index': ['x'],
                'values': 'y',
                'onValues': ['a', 'b'],
                'aggregate': 'sum',
            },
        }
    )
    definition['edges'] = [
        {'id': 'edge', 'source': 'source', 'target': 'pivot', 'port': 'input'}
    ]
    definition['output'] = 'pivot'
    asset = asset_for(
        notebook,
        complete(
            submit(notebook, definition, config('table', columns=['b', 'a', 'x']))
        ),
    )
    assert asset['snapshot']['columns'] == ['b', 'a', 'x']
    assert [
        row['values']
        for row in execute_query(asset, {'sort': [{'column': 'x'}]})['rows']
    ] == [
        {'b': 20, 'a': 10, 'x': 1},
        {'b': 40, 'a': 30, 'x': 2},
    ]
    assert client.delete(f'/api/v1/records/{asset["id"]}').status_code == 409


def complete_query(job):
    from studio.notebook_execution import process_notebook

    with session() as db:
        values = db.get(Record, job['id']).data
    process_notebook(values, 'notebook-query')
    return client.get(f'/api/v1/jobs/{job["id"]}').json()


def test_query_api_cancellation_cache_and_immutable_view():
    notebook, dataset, _, definition = seed()
    resource = asset_for(
        notebook,
        complete(submit(notebook, definition, config('table', columns=['x', 'y']))),
    )
    base = f'/api/v1/diagrams/{notebook["id"]}'
    route = f'{base}/charts/{resource["id"]}'
    query = client.post(f'{route}/queries', json={'offset': 10}).json()
    result = complete_query(query)
    assert result['result']['rows'][0]['values'] == {'x': 10, 'y': 30}
    duplicate = complete_query(
        client.post(f'{route}/queries', json={'offset': 10}).json()
    )
    assert duplicate['result'] == result['result']
    cancelled = client.post(f'{route}/queries', json={}).json()
    assert client.delete(f'{base}/queries/{cancelled["id"]}').status_code == 204
    assert complete_query(cancelled)['status'] == 'cancelled'
    assert client.delete(f'/api/v1/records/{dataset["id"]}').status_code == 204
    view = client.post(
        f'{route}/views',
        json={'kind': 'pivot', 'measures': [{'column': 'y', 'aggregate': 'mean'}]},
    ).json()
    new_asset = asset_for(notebook, complete_query(view))
    assert new_asset['snapshot']['path'] == resource['snapshot']['path']
    assert new_asset['id'] != resource['id']
    assert client.get(route).json()['chart']['kind'] == 'table'
    assert execute_query(new_asset, {'mode': 'pivot'})['totals']['c0'] == 25.5


def test_budget_failure_keeps_api_and_existing_snapshot_available(monkeypatch):
    notebook, _, _, definition = seed()
    resource = asset_for(notebook, complete(submit(notebook, definition)))
    monkeypatch.setenv('NOTEBOOK_PROCESS_MEMORY_BYTES', '1')
    failed = complete(submit(notebook, definition))
    assert failed['status'] == 'failed'
    assert 'memory' in failed['error']
    assert client.get('/api/v1/health').status_code == 200
    assert (
        client.get(
            f'/api/v1/diagrams/{notebook["id"]}/charts/{resource["id"]}/image'
        ).status_code
        == 200
    )
    assert not (DATA_DIR / 'notebooks' / notebook['id'] / failed['id']).exists()


def test_timeout_and_restart_remove_partial_files(monkeypatch):
    from studio.notebook_storage import storage_directory

    notebook, _, _, definition = seed()
    monkeypatch.setenv('NOTEBOOK_TIMEOUT_SECONDS', '0')
    failed = complete(submit(notebook, definition))
    assert failed['status'] == 'failed'
    assert 'exceeded 0 seconds' in failed['error']
    job = submit(notebook, definition)
    directory = storage_directory(notebook['id'], job['id'])
    directory.mkdir(parents=True)
    (directory / 'data.partial').write_bytes(b'partial')
    with session() as db:
        update(db.get(Record, job['id']), status='running')
    recover_notebook()
    assert not directory.exists()
    assert client.get(f'/api/v1/jobs/{job["id"]}').json()['status'] == 'interrupted'


def test_legacy_snapshot_is_read_without_migration():
    notebook, _, _, definition = seed()
    values = {
        'definition': definition,
        'chart': config(),
        'snapshot': {
            'series': [{'name': 'y', 'points': [{'x': 1, 'y': 2}]}],
            'missing': 0,
        },
        'generatedAt': '2026-01-01T00:00:00Z',
        'inputVersions': {},
    }
    with session() as db:
        saved = insert(db, 'notebook-chart', values, notebook['id'])
    route = f'/api/v1/diagrams/{notebook["id"]}/charts/{saved["id"]}'
    assert client.get(route).json() == saved
    assert client.get(f'{route}?summary=true').json() == saved
    assert client.post(f'{route}/queries', json={}).status_code == 422


def test_recovery_removes_files_from_an_uncommitted_copy():
    directory = DATA_DIR / 'notebooks' / 'uncommitted-copy' / 'resource'
    directory.mkdir(parents=True, exist_ok=True)
    (directory / 'chart.partial').write_bytes(b'incomplete copy')
    recover_notebook()
    assert not directory.parent.exists()


def test_rolled_back_notebook_deletion_preserves_files():
    from studio.deletion import delete_record

    notebook, _, _, definition = seed()
    resource = asset_for(notebook, complete(submit(notebook, definition)))
    path = DATA_DIR / resource['snapshot']['path']
    with pytest.raises(RuntimeError, match='rollback'):
        with session() as db:
            delete_record(db, notebook['id'])
            raise RuntimeError('rollback')
    assert path.is_file()
    assert client.get(f'/api/v1/diagrams/{notebook["id"]}').status_code == 200
