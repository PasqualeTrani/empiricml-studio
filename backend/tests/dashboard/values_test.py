"""Filter option pagination and scalar identity through the supervised dispatch."""

from datetime import date

import polars as pl
import pytest
from studio.dashboard.schemas import Definition, Item
from studio.dashboard.worker import ResultCache, compute


def payload(path, column):
    definition = Definition(
        datasetIds=['dataset'],
        pages=[
            {
                'id': 'page',
                'title': 'Page',
                'items': [
                    {
                        'id': 'filter',
                        'kind': 'filter',
                        'datasetId': 'dataset',
                        'filter': {'column': column, 'op': 'in'},
                    }
                ],
            }
        ],
    ).model_dump()
    return {
        'operation': 'filter-values',
        'definition': definition,
        'pageId': 'page',
        'itemId': 'filter',
        'search': '',
        'offset': 0,
        'sources': {'dataset': {'path': str(path), 'version': 'version'}},
    }


def test_distinct_choices_are_sorted_paged_and_ignore_temporary_filters(tmp_path):
    path = tmp_path / 'choices.parquet'
    pl.DataFrame(
        {'category': [f'{i:03}' for i in range(205)] + ['null', None, '000']}
    ).write_parquet(path)
    request = payload(path, 'category')
    request['filters'] = [
        {'datasetId': 'dataset', 'column': 'category', 'op': 'in', 'values': ['000']}
    ]
    cache = ResultCache()
    first = compute(request, cache)
    second = compute({**request, 'offset': 100}, cache)
    last = compute({**request, 'offset': 200}, cache)
    assert first['hasMore'] and second['hasMore'] and not last['hasMore']
    values = first['values'] + second['values'] + last['values']
    assert len(values) == len(set(values)) == 207
    assert values[0] is None and values[-1] == 'null'
    assert compute({**request, 'search': '20'}, cache)['values'] == [
        '020',
        '120',
        '200',
        '201',
        '202',
        '203',
        '204',
    ]
    assert compute({**request, 'search': 'absent'}, cache) == {
        'values': [],
        'hasMore': False,
    }


@pytest.mark.parametrize(
    'values,expected',
    [
        ([True, False, None], [None, False, True]),
        ([1.0, 2.0, None], [None, 1.0, 2.0]),
        ([date(2026, 1, 1), None], [None, '2026-01-01']),
    ],
)
def test_option_scalars_retain_their_types(tmp_path, values, expected):
    path = tmp_path / 'typed.parquet'
    pl.DataFrame({'value': values}).write_parquet(path)
    assert compute(payload(path, 'value'), ResultCache())['values'] == expected


def test_historical_text_and_visualizations_remain_readable():
    for kind in ['area', 'box', 'separator', 'image', 'text']:
        item = Item(id='old', kind=kind, markdown='**original**')
        assert item.textFormat == 'markdown'
        assert item.markdown == '**original**'
        assert item.filter is None
