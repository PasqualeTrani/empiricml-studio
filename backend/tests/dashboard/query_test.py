"""Numerical and trust-boundary evidence for the dashboard query engine."""

from datetime import date

import polars as pl
import pytest
from studio.dashboard.formulas import Compiler
from studio.dashboard.query import execute, filtered, prepared
from studio.dashboard.schemas import Item
from studio.dashboard.worker import ResultCache, compute


@pytest.fixture
def source(tmp_path):
    path = tmp_path / 'source.parquet'
    pl.DataFrame(
        {
            'category': ['a', 'a', 'b', None, ''],
            'group': ['x', 'y', 'x', 'y', 'x'],
            'x': [1.0, 3.0, -2.0, None, 0.0],
            'y': [2.0, 6.0, -4.0, 8.0, 0.0],
            'day': [date(2025, 1, i) for i in range(1, 6)],
        }
    ).write_parquet(path)
    return path


def run(source, kind, **query):
    frame, compiler = prepared(source, [])
    item = Item(id='item', kind=kind, datasetId='dataset', query=query).model_dump()
    return execute(frame, compiler, item)


@pytest.mark.parametrize('kind', ['bar', 'line', 'area', 'heatmap', 'pivot'])
def test_aggregates_cover_all_rows_and_pivot_totals(source, kind):
    result = run(
        source,
        kind,
        dimensions=['category', 'group'],
        measures=[{'column': 'x', 'aggregation': 'mean'}],
    )
    assert len(result['rows']) == (4 if kind == 'pivot' else 5)
    assert {row['category'] for row in result['rows']} == {'a', 'b', '', None}
    if kind == 'pivot':
        assert result['grandTotals']['value:0'] == 0.5
        assert (
            next(r for r in result['rowTotals'] if r['category'] == 'a')['value:0'] == 2
        )


@pytest.mark.parametrize(
    'operation,expected',
    [
        ('rows', 5),
        ('count', 4),
        ('distinct', 4),
        ('sum', 2),
        ('mean', 0.5),
        ('min', -2),
        ('max', 3),
        ('median', 0.5),
        ('std', pytest.approx(2.081665999)),
    ],
)
def test_all_aggregations(source, operation, expected):
    assert (
        run(source, 'kpi', measures=[{'column': 'x', 'aggregation': operation}])[
            'value'
        ]
        == expected
    )


def test_pie_rejects_negative_and_preserves_missing(source):
    with pytest.raises(ValueError, match='non-negative'):
        run(
            source,
            'pie',
            dimensions=['category'],
            measures=[{'column': 'x', 'aggregation': 'sum'}],
        )
    result = run(
        source, 'donut', dimensions=['category'], measures=[{'aggregation': 'rows'}]
    )
    assert sum(r['value:0'] for r in result['rows']) == 5


def test_histogram_box_scatter_and_pairwise_correlation(source):
    histogram = run(source, 'histogram', x='x', bins=3)
    assert sum(row['count'] for row in histogram['rows']) == 4
    box = run(source, 'box', x='x')['rows'][0]
    assert box == {'min': -2, 'q1': -0.5, 'median': 0.5, 'q3': 1.5, 'max': 3}
    scatter = run(source, 'scatter', x='x', y='y')
    assert scatter['total'] == 4 and not scatter['density']
    correlation = run(source, 'correlation', columns=['x', 'y'])
    assert all(row['value'] == pytest.approx(1) for row in correlation['rows'])


def test_density_does_not_sample(tmp_path):
    path = tmp_path / 'large.parquet'
    pl.DataFrame({'x': range(10001), 'y': range(10001)}).write_parquet(path)
    result = run(path, 'scatter', x='x', y='y')
    assert result['density'] and result['total'] == 10001
    assert len(result['rows']) <= 10000
    assert sum(r['count'] for r in result['rows']) == 10001


def test_nulls_zero_base_and_temporal_kpi(source):
    result = run(source, 'kpi', measures=[{'aggregation': 'rows'}], target=0)
    assert result['percent'] is None
    result = run(
        source,
        'kpi',
        measures=[{'column': 'x', 'aggregation': 'sum'}],
        dateColumn='day',
        interval=['2025-01-03', '2025-01-05'],
    )
    assert result['value'] == -2 and result['base'] == 4 and result['percent'] == -150
    with pytest.raises(ValueError, match='explicit interval'):
        run(source, 'kpi', measures=[{'aggregation': 'rows'}], dateColumn='day')


def test_filters_and_pagination(source, tmp_path):
    frame, _ = prepared(source, [])
    rules = [
        {'column': 'category', 'op': 'in', 'values': ['a', 'b']},
        {'column': 'x', 'op': 'range', 'values': [0, 2]},
    ]
    assert filtered(frame, rules).collect().height == 1
    assert (
        filtered(frame, [{'column': 'category', 'op': 'missing', 'values': []}])
        .collect()
        .height
        == 1
    )
    with pytest.raises(ValueError, match='unavailable'):
        filtered(frame, [{'column': 'removed', 'op': 'present', 'values': []}])
    path = tmp_path / 'table.parquet'
    pl.DataFrame({'x': range(250)}).write_parquet(path)
    result = run(path, 'table', offset=100, sort='x', descending=True)
    assert (
        result['total'] == 250
        and len(result['rows']) == 100
        and result['rows'][0]['x'] == 149
    )


def test_formula_language_is_safe_and_null_aware(source):
    formulas = [
        {'name': 'ratio', 'expression': 'col("y") / col("x")', 'kind': 'row'},
        {'name': 'total', 'expression': 'mean(ref("ratio"))', 'kind': 'aggregate'},
    ]
    frame, compiler = prepared(source, formulas)
    assert frame.select('ratio').collect()['ratio'].to_list() == [
        2.0,
        2.0,
        2.0,
        None,
        None,
    ]
    assert frame.select(compiler.formula('total')[0]).collect().item() == 2
    for expression in [
        '__import__("os").system("id")',
        'col("x")[0]',
        'sum(col("x")) + col("y")',
        'sum(mean(col("x")))',
    ]:
        with pytest.raises(ValueError):
            Compiler(
                {'x': pl.Float64, 'y': pl.Float64},
                [{'name': 'bad', 'expression': expression, 'kind': 'row'}],
            ).formula('bad')
    with pytest.raises(ValueError, match='Circular'):
        Compiler(
            {},
            [
                {'name': 'a', 'expression': 'ref("b")', 'kind': 'row'},
                {'name': 'b', 'expression': 'ref("a")', 'kind': 'row'},
            ],
        ).formula('a')


def test_result_cardinality_is_explicit(source, monkeypatch):
    monkeypatch.setattr('studio.dashboard.tables.MAX_RESULTS', 2)
    with pytest.raises(ValueError, match='narrow'):
        run(source, 'bar', dimensions=['category'], measures=[{'aggregation': 'rows'}])


def test_lru_bounds_and_eviction():
    cache = ResultCache(12)
    cache.put('a', '12345')
    cache.put('b', '12345')
    assert cache.get('a') == '12345'
    cache.put('c', '12345')
    assert cache.get('b') is None and cache.size == 12
    cache.put('too-large', 'x' * 20)
    assert cache.size == 12


def test_batch_partial_errors_and_layout_independent_cache(source):
    from studio.dashboard.schemas import Batch, Definition

    definition = Definition(
        datasetIds=['d'],
        pages=[
            {
                'id': 'p',
                'title': 'Page',
                'items': [
                    Item(
                        id='good',
                        kind='kpi',
                        datasetId='d',
                        query={'measures': [{'aggregation': 'rows'}]},
                    ),
                    Item(
                        id='bad',
                        kind='scatter',
                        datasetId='d',
                        layout={'x': 8},
                        query={'x': 'missing', 'y': 'y'},
                    ),
                ],
            }
        ],
    )
    payload = Batch(definition=definition, pageId='p', versions={'d': 'v'}).model_dump()
    payload['sources'] = {'d': {'path': str(source), 'version': 'v'}}
    cache = ResultCache()
    result = compute(payload, cache)
    assert result['good']['data']['value'] == 5 and 'error' in result['bad']
    payload['definition']['pages'][0]['items'][0]['layout']['y'] = 15
    assert compute(payload, cache)['good']['cached']


def test_grouped_histogram_and_half_open_row_details(source):
    result = run(source, 'histogram', x='x', dimensions=['group'], bins=2)
    assert sum(row['count'] for row in result['rows']) == 4
    assert {row['group'] for row in result['rows']} == {'x', 'y'}
    frame, _ = prepared(source, [])
    assert filtered(
        frame,
        [{'column': 'x', 'op': 'range', 'values': [1, 3], 'upperInclusive': False}],
    ).collect()['x'].to_list() == [1]
    assert (
        filtered(
            frame,
            [{'column': 'day', 'op': 'range', 'values': ['2025-01-01', '2025-01-02']}],
        )
        .collect()
        .height
        == 2
    )


def test_version_changes_invalidate_results(source):
    from studio.dashboard.schemas import Batch, Definition
    from studio.dashboard.worker import BatchRunner

    definition = Definition(
        datasetIds=['d'],
        pages=[
            {
                'id': 'p',
                'title': 'Page',
                'items': [
                    Item(
                        id='k',
                        kind='kpi',
                        datasetId='d',
                        query={'measures': [{'aggregation': 'rows'}]},
                    )
                ],
            }
        ],
    )
    payload = Batch(
        definition=definition, pageId='p', versions={'d': 'one'}
    ).model_dump()
    payload['sources'] = {'d': {'path': str(source), 'version': 'one'}}
    cache = ResultCache()
    assert not BatchRunner(payload, cache).run()['k']['cached']
    assert BatchRunner(payload, cache).run()['k']['cached']
    payload['sources']['d']['version'] = 'two'
    assert not BatchRunner(payload, cache).run()['k']['cached']


def test_timezone_aware_date_filters_and_temporal_kpi(tmp_path):
    from datetime import datetime, timezone

    path = tmp_path / 'dates.parquet'
    pl.DataFrame(
        {
            'time': [
                datetime(2025, 1, day, tzinfo=timezone.utc) for day in range(1, 5)
            ],
            'value': [1, 2, 3, 4],
        }
    ).write_parquet(path)
    result = run(
        path,
        'kpi',
        measures=[{'column': 'value', 'aggregation': 'sum'}],
        dateColumn='time',
        interval=['2025-01-03', '2025-01-05'],
    )
    assert result['value'] == 7 and result['base'] == 3
    frame, _ = prepared(path, [])
    result = filtered(
        frame,
        [{'column': 'time', 'op': 'range', 'values': ['2025-01-02', '2025-01-03']}],
    ).collect()
    assert result.height == 2


def test_invalid_measure_types_and_unused_measures_are_rejected(source):
    with pytest.raises(ValueError, match='numeric'):
        run(source, 'kpi', measures=[{'column': 'category', 'aggregation': 'mean'}])
    with pytest.raises(ValueError, match='exactly one'):
        run(source, 'kpi', measures=[{'aggregation': 'rows'}, {'aggregation': 'rows'}])
