"""Notebook charts retain full, immutable results without publishing ETL datasets."""

from datetime import date

import polars as pl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from studio.api import app
from studio.db import DATA_DIR, Record, insert, session, update
from studio.etl_execution import process_etl
from studio.notebook_charts import ChartConfiguration, chart_snapshot, generate_chart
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
    assert len(first['snapshot']['series'][0]['points']) == 12
    second = asset_for(notebook, complete(submit(notebook, definition)))
    assert second['inputVersions'] == {dataset['id']: newer['id']}
    assert second['snapshot']['series'][0]['points'] == [{'x': 99, 'y': 123}]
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
    assert (
        client.get(f'/api/v1/diagrams/{copied["id"]}/charts/{copied_id}').json()[
            'snapshot'
        ]
        == asset['snapshot']
    )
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
    recover()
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
    if kind == 'histogram':
        assert sum(item['count'] for item in asset['snapshot']['bins']) == 12
    elif kind == 'table':
        assert asset['snapshot']['columns'] == ['y', 'x']
        assert len(asset['snapshot']['rows']) == 12
    else:
        assert len(asset['snapshot']['series'][0]['points']) == 12


def test_null_nonfinite_and_temporal_values_sort_and_preserve_line_gaps():
    frame = pl.DataFrame(
        {
            'x': [date(2026, 3, 1), date(2026, 1, 1), date(2026, 2, 1)],
            'y': [3.0, 1.0, float('inf')],
        }
    )
    result = chart_snapshot(frame.lazy(), config())
    assert result['missing'] == 1
    assert result['series'][0]['points'] == [
        {'x': '2026-01-01', 'y': 1},
        {'x': '2026-02-01', 'y': None},
        {'x': '2026-03-01', 'y': 3},
    ]


def test_multimeasure_groups_and_duplicate_bar_categories():
    frame = pl.DataFrame(
        {'x': ['a', 'a'], 'y': [1, 2], 'z': [3, 4], 'group': ['one', 'two']}
    )
    chart = config('bar', group='group')
    chart['y'] = ['y', 'z']
    assert len(chart_snapshot(frame.lazy(), chart)['series']) == 4
    chart['group'] = None
    with pytest.raises(ValueError, match='Duplicate category'):
        chart_snapshot(frame.lazy(), chart)


@pytest.mark.parametrize(
    'kind,size', [('trend', 10001), ('scatter', 10001), ('table', 25001)]
)
def test_row_limits_never_truncate(kind, size):
    frame = pl.DataFrame({'x': range(size), 'y': range(size)})
    with pytest.raises(ValueError, match='filter or aggregate'):
        chart_snapshot(frame.lazy(), config(kind, columns=['x', 'y']))


def test_series_and_byte_limits():
    frame = pl.DataFrame({'x': range(21), 'y': range(21), 'g': range(21)})
    with pytest.raises(ValueError, match='filter or aggregate'):
        chart_snapshot(frame.lazy(), config(group='g'))
    config_data = config('table', columns=['x'])
    job = {
        'configuration': {'chart': config_data, 'definition': {}},
        'inputVersions': {},
    }
    with pytest.raises(ValueError, match='filter or aggregate'):
        generate_chart(pl.DataFrame({'x': ['a' * 2_100_000]}).lazy(), job)


def test_histogram_aggregates_entire_input_and_counts_missing():
    frame = pl.DataFrame(
        {'x': [float(i) for i in range(20001)] + [None, float('nan'), float('inf')]}
    )
    chart = config('histogram', bins=10)
    result = chart_snapshot(frame.lazy(), chart)
    assert len(result['bins']) == 10
    assert sum(item['count'] for item in result['bins']) == 20001
    assert result['missing'] == 3
    with pytest.raises(ValueError):
        ChartConfiguration(kind='histogram', x='x', bins=101)


@pytest.mark.parametrize('kind', ['trend', 'bar', 'scatter', 'histogram', 'table'])
def test_empty_results_are_explicit(kind):
    result = chart_snapshot(
        pl.DataFrame(schema={'x': pl.Float64, 'y': pl.Float64}).lazy(),
        config(kind, columns=['x']),
    )
    assert (
        not result.get('series') and not result.get('bins') and not result.get('rows')
    )


def test_failed_generation_does_not_replace_canvas_or_publish_asset(monkeypatch):
    notebook, _, _, definition = seed()
    job = submit(notebook, definition)

    def timeout(*_):
        raise TimeoutError('ETL operation exceeded the configured timeout')

    monkeypatch.setattr('studio.etl_execution.controlled_execute', timeout)
    failed = complete(job)
    assert failed['status'] == 'failed'
    assert 'timeout' in failed['error']
    assert (
        client.get(f'/api/v1/diagrams/{notebook["id"]}').json()['definition']
        == notebook['definition']
    )
    with session() as db:
        assert not records(db, 'notebook-chart')


def test_decimal_and_time_values_remain_representable():
    from datetime import time
    from decimal import Decimal

    frame = pl.DataFrame(
        {'x': [time(9, 30), time(10, 30)], 'y': [Decimal('1.25'), Decimal('2.50')]}
    )
    result = chart_snapshot(frame.lazy(), config())
    assert result['series'][0]['points'] == [
        {'x': '09:30:00', 'y': 1.25},
        {'x': '10:30:00', 'y': 2.5},
    ]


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
    assert sorted(asset['snapshot']['rows'], key=lambda row: row['x']) == [
        {'b': 20, 'a': 10, 'x': 1},
        {'b': 40, 'a': 30, 'x': 2},
    ]
    assert client.delete(f'/api/v1/records/{asset["id"]}').status_code == 409


def test_missing_group_and_null_observations_are_reported():
    frame = pl.DataFrame(
        {'x': [1.0, None, 3.0], 'y': [2.0, 4.0, None], 'group': [None, 'a', 'a']}
    )
    assert chart_snapshot(frame.lazy(), config(group='group'))['missing'] == 3


def test_exact_point_series_and_table_limits_are_accepted():
    frame = pl.DataFrame(
        {
            'x': range(10000),
            'y': range(10000),
            'group': [str(index % 20) for index in range(10000)],
        }
    )
    result = chart_snapshot(frame.lazy(), config(group='group'))
    assert len(result['series']) == 20
    assert sum(len(series['points']) for series in result['series']) == 10000
    table = pl.DataFrame({'x': range(25000), 'y': range(25000)})
    assert (
        len(chart_snapshot(table.lazy(), config('table', columns=['x', 'y']))['rows'])
        == 25000
    )
