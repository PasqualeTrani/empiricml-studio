"""Server windowing, stable row identity, pivot totals and immutable views."""

import json

import polars as pl
import pytest
from studio.notebook_charts import generate_chart
from studio.notebook_query import execute_query
from studio.notebook_schemas import ChartConfiguration, NotebookQuery
from studio.notebook_views import validate_view


def asset(frame, kind='table', **values):
    config = ChartConfiguration(kind=kind, **values).model_dump()
    return generate_chart(
        frame.lazy(),
        {
            'id': 'query-fixture',
            'notebookId': 'queries',
            'configuration': {'chart': config, 'definition': {}},
            'inputVersions': {},
        },
    )


def test_stable_sort_filter_last_row_and_wide_windows():
    data = pl.DataFrame({'a': [1] * 500, **{f'c{i}': range(500) for i in range(30)}})
    resource = asset(data, columns=data.columns)
    window = execute_query(
        resource, {'offset': 499, 'columnOffset': 21, 'sort': [{'column': 'a'}]}
    )
    assert window['rows'][0]['id'] == 499
    assert len(window['columns']) == 10
    assert window['rows'][0]['values']['c29'] == 499
    filtered = execute_query(
        resource, {'filters': [{'column': 'c0', 'operator': 'gt', 'value': 497}]}
    )
    assert filtered['rowCount'] == 2
    assert [row['id'] for row in filtered['rows']] == [498, 499]
    with pytest.raises(ValueError):
        NotebookQuery(limit=201)
    with pytest.raises(ValueError):
        NotebookQuery(columnLimit=21)


def test_large_cells_are_explicit_and_complete_content_is_separate():
    value = 'é' * 1_100_000
    resource = asset(pl.DataFrame({'text': [value]}), columns=['text'])
    result = execute_query(resource, {})
    assert result['rows'][0]['values']['text']['largeCell'] is True
    assert len(json.dumps(result).encode()) < 1024**2
    assert execute_query(resource, {'mode': 'cell', 'rowId': 0, 'column': 'text'}) == {
        'cell': value
    }


def pivot_asset():
    return asset(
        pl.DataFrame(
            {
                'region': ['a', 'a', 'a', 'b', None],
                'city': ['x', 'x', 'y', 'z', 'n'],
                'year': [2025, 2025, 2026, 2026, 2026],
                'value': [2.0, 4.0, 9.0, float('inf'), None],
            }
        ),
        'pivot',
        rowDimensions=['region', 'city'],
        columnDimensions=['year'],
        measures=[
            {'column': 'value', 'aggregate': 'mean'},
            {'column': 'value', 'aggregate': 'sum'},
            {'aggregate': 'count'},
        ],
    )


def test_pivot_multilevel_null_groups_direct_totals_and_drilldown():
    resource = pivot_asset()
    window = execute_query(resource, {'mode': 'pivot'})
    assert window['rowCount'] == 3
    assert window['columnCount'] == 9
    assert window['rows'][0]['expandable']
    assert window['rows'][0]['values']['c6'] == 5.0
    assert window['rows'][1]['values']['c6'] is None
    assert window['totals']['c6'] == 5.0
    assert window['totals']['c7'] == 15.0
    child = execute_query(resource, {'mode': 'pivot', 'path': ['a']})
    assert child['rowCount'] == 2
    assert child['rows'][0]['path'] == ['a', 'x']
    assert child['rows'][0]['expandable'] is False
    detail = execute_query(
        resource, {'mode': 'rows', 'path': ['a', 'x'], 'columnPath': [2025]}
    )
    assert detail['rowCount'] == 2
    assert [row['values']['value'] for row in detail['rows']] == [2, 4]
    null_group = execute_query(resource, {'mode': 'pivot', 'path': [None]})
    assert null_group['rows'][0]['path'] == [None, 'n']


def test_views_reuse_saved_data_and_cardinality_errors_are_explicit(monkeypatch):
    resource = pivot_asset()
    original = resource['snapshot']['path']
    resource['chart']['measures'] = [{'column': 'value', 'aggregate': 'max'}]
    assert validate_view(resource)['snapshot']['path'] == original
    assert execute_query(resource, {'mode': 'pivot'})['totals']['c2'] == 9
    monkeypatch.setenv('NOTEBOOK_MAX_PIVOT_COLUMNS', '2')
    with pytest.raises(ValueError, match='filter or change'):
        validate_view(resource)
    monkeypatch.setenv('NOTEBOOK_MAX_PIVOT_COLUMNS', '200')
    monkeypatch.setenv('NOTEBOOK_MAX_PIVOT_GROUPS', '2')
    with pytest.raises(ValueError, match='3 groups'):
        execute_query(resource, {'mode': 'pivot'})


def test_all_invalid_measures_and_empty_input_return_null():
    resource = asset(
        pl.DataFrame({'value': [None, float('nan'), float('inf')]}),
        'pivot',
        measures=[
            {'column': 'value', 'aggregate': kind}
            for kind in ['sum', 'mean', 'min', 'max']
        ],
    )
    result = execute_query(resource, {'mode': 'pivot'})
    assert list(result['totals'].values()) == [None] * 4


def test_query_cache_ttl_and_byte_budget(monkeypatch):
    import os
    import time

    from studio.notebook_cache import cache_path, read_result, write_result

    job = {'notebookId': 'cache-tests', 'cacheKey': 'first'}
    write_result(job, {'rows': [], 'text': 'a' * 100})
    assert read_result(job)['rows'] == []
    path = cache_path('cache-tests', 'first')
    os.utime(path, (time.time() - 601, time.time() - 601))
    assert read_result(job) is None
    monkeypatch.setenv('NOTEBOOK_QUERY_CACHE_BYTES', '50')
    with pytest.raises(ValueError, match='cache budget'):
        write_result(job, {'text': 'a' * 100})
    assert not path.exists()


def test_pivot_measure_sort_preserves_stable_group_ties():
    resource = asset(
        pl.DataFrame({'group': ['a', 'b', 'c'], 'value': [3, 9, 9]}),
        'pivot',
        rowDimensions=['group'],
        measures=[{'column': 'value', 'aggregate': 'sum'}],
    )
    result = execute_query(
        resource, {'mode': 'pivot', 'sort': [{'column': 'c0', 'descending': True}]}
    )
    assert [row['label'] for row in result['rows']] == ['b', 'c', 'a']


def test_pivot_count_sort_treats_absent_cells_as_zero():
    resource = asset(
        pl.DataFrame({'group': ['a', 'a', 'b'], 'category': ['x', 'x', 'y']}),
        'pivot',
        rowDimensions=['group'],
        columnDimensions=['category'],
        measures=[{'column': None, 'aggregate': 'count'}],
    )
    result = execute_query(
        resource, {'mode': 'pivot', 'sort': [{'column': 'c0', 'descending': False}]}
    )
    assert [row['label'] for row in result['rows']] == ['b', 'a']
    assert [row['values']['c0'] for row in result['rows']] == [0, 2]


def test_query_cache_discards_partial_writes():
    from studio.notebook_cache import cache_path, prune_cache

    path = cache_path('partial-cache', 'interrupted').with_suffix('.partial')
    path.write_text('incomplete')
    prune_cache()
    assert not path.exists()
