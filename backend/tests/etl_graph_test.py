"""Executable evidence for every visual transformation family and graph boundary."""

from datetime import datetime

import polars as pl
import pytest
from studio.etl_graph import compile_graph, graph_order
from studio.etl_transforms import transform


def frame():
    return pl.DataFrame(
        {
            'id': [3, 1, 2, 4],
            'group': ['a', 'a', 'b', 'b'],
            'x': [3.0, 1.0, None, 4.0],
            'text': [' C ', ' A ', ' B ', ' D '],
        }
    ).lazy()


@pytest.mark.parametrize(
    ('operation', 'params', 'columns', 'height'),
    [
        ('select', {'columns': ['x', 'id']}, ['x', 'id'], 4),
        ('drop', {'columns': ['text']}, ['id', 'group', 'x'], 4),
        (
            'rename',
            {'mapping': [{'from': 'x', 'to': 'value'}]},
            ['id', 'group', 'value', 'text'],
            4,
        ),
        (
            'cast',
            {'columns': ['id'], 'dtype': 'String'},
            ['id', 'group', 'x', 'text'],
            4,
        ),
        ('drop_nulls', {'columns': ['x']}, ['id', 'group', 'x', 'text'], 3),
        ('fill', {'columns': ['x'], 'value': 0}, ['id', 'group', 'x', 'text'], 4),
        ('sort', {'columns': ['id']}, ['id', 'group', 'x', 'text'], 4),
        (
            'slice',
            {'orderBy': ['id'], 'offset': 1, 'length': 2},
            ['id', 'group', 'x', 'text'],
            2,
        ),
        (
            'unique',
            {'columns': ['group'], 'orderBy': ['id']},
            ['id', 'group', 'x', 'text'],
            2,
        ),
        (
            'unpivot',
            {'index': ['id'], 'columns': ['x']},
            ['id', 'variable', 'value'],
            4,
        ),
    ],
)
def test_column_and_row_operations(operation, params, columns, height):
    result = transform(operation, [frame()], params).collect()
    assert result.columns == columns
    assert result.height == height


def test_calculations_and_recursive_predicates():
    predicate = {
        'op': 'and',
        'args': [
            {
                'op': 'between',
                'args': [{'column': 'id'}, {'literal': 1}, {'literal': 3}],
            },
            {'op': 'not', 'args': [{'op': 'is_null', 'args': [{'column': 'x'}]}]},
        ],
    }
    filtered = transform('filter', [frame()], {'predicate': predicate})
    expression = {
        'op': 'when',
        'args': [
            predicate,
            {'op': 'multiply', 'args': [{'column': 'x'}, {'literal': 2}]},
            {'literal': 0},
        ],
    }
    result = transform(
        'calculate', [filtered], {'alias': 'double', 'expression': expression}
    ).collect()
    assert result['double'].to_list() == [6.0, 2.0]


@pytest.mark.parametrize(
    ('action', 'extra', 'expected'),
    [
        ('lower', {}, ' c '),
        ('upper', {}, ' C '),
        ('trim', {}, 'C'),
        ('replace', {'pattern': 'C', 'replacement': 'X'}, ' X '),
        ('extract', {'pattern': r' (\w) '}, 'C'),
        ('split', {'pattern': ' '}, ['', 'C', '']),
        ('concat', {'columns': ['group', 'text'], 'pattern': '-'}, 'a- C '),
    ],
)
def test_text(action, extra, expected):
    result = transform(
        'text',
        [frame()],
        {'column': 'text', 'alias': 'result', 'action': action, **extra},
    ).collect()
    assert result['result'].to_list()[0] == expected


@pytest.mark.parametrize(
    'action',
    [
        'parse',
        'year',
        'month',
        'day',
        'weekday',
        'hour',
        'minute',
        'second',
        'difference',
        'truncate',
        'convert_timezone',
        'replace_timezone',
    ],
)
def test_dates(action):
    source = pl.DataFrame(
        {
            'date': [datetime(2025, 2, 3, 4, 5, 6)],
            'other': [datetime(2025, 2, 1)],
            'string': ['2025-02-03'],
        }
    ).lazy()
    if action == 'convert_timezone':
        source = source.with_columns(pl.col('date').dt.replace_time_zone('UTC'))
    params = {
        'column': 'string' if action == 'parse' else 'date',
        'alias': 'result',
        'action': action,
        'other': 'other',
        'timezone': 'Europe/Rome',
    }
    result = transform('date', [source], params).collect()
    assert result['result'].null_count() == 0
    if action == 'difference':
        assert result['result'][0] == 2


@pytest.mark.parametrize(
    'dtype', ['Int64', 'Int32', 'Float64', 'Float32', 'String', 'Boolean']
)
def test_cast_numeric(dtype):
    assert (
        str(
            transform(
                'cast', [frame()], {'columns': ['id'], 'dtype': dtype}
            ).collect_schema()['id']
        )
        == dtype
    )


@pytest.mark.parametrize(
    ('dtype', 'value'),
    [('Date', '2025-01-01'), ('Datetime', '2025-01-01T12:00:00'), ('Time', '12:00:00')],
)
def test_cast_temporal(dtype, value):
    result = transform(
        'cast',
        [pl.DataFrame({'x': [value]}).lazy()],
        {'columns': ['x'], 'dtype': dtype},
    ).collect()
    assert result['x'].null_count() == 0


def test_missing_values_and_explicit_order():
    source = pl.DataFrame({'id': [3, 1, 2], 'x': [None, 1.0, float('nan')]}).lazy()
    result = transform(
        'fill',
        [source],
        {'columns': ['x'], 'strategy': 'forward', 'nan': True, 'orderBy': ['id']},
    ).collect()
    assert result['x'].to_list() == [1.0, 1.0, 1.0]
    with pytest.raises(ValueError, match='orderBy'):
        transform('fill', [source], {'columns': ['x'], 'strategy': 'backward'})


@pytest.mark.parametrize(
    'how', ['inner', 'left', 'right', 'full', 'semi', 'anti', 'cross', 'asof']
)
def test_join_variants(how):
    right = pl.DataFrame({'id': [1, 2, 5], 'value': [10, 20, 50]}).lazy()
    result = transform(
        'join',
        [frame(), right],
        {'how': how, 'leftOn': ['id'], 'rightOn': ['id']},
    ).collect()
    assert (
        result.height
        == {
            'inner': 2,
            'left': 4,
            'right': 3,
            'full': 5,
            'semi': 2,
            'anti': 2,
            'cross': 12,
            'asof': 4,
        }[how]
    )


def test_join_defaults_and_schema_failures():
    for removed in ['suffix', 'validate', 'strategy', 'tolerance', 'by', 'orderBy']:
        with pytest.raises(ValueError, match='unsupported field'):
            transform(
                'join',
                [frame(), frame()],
                {'leftOn': ['id'], 'rightOn': ['id'], removed: 'x'},
            )
    with pytest.raises(ValueError, match='one key'):
        transform(
            'join',
            [frame(), frame()],
            {'how': 'asof', 'leftOn': ['id', 'group'], 'rightOn': ['id', 'group']},
        )
    with pytest.raises(pl.exceptions.ColumnNotFoundError, match='absent'):
        transform('select', [frame()], {'columns': ['absent']}).collect_schema()
    with pytest.raises(pl.exceptions.InvalidOperationError):
        transform('cast', [frame()], {'columns': ['text'], 'dtype': 'Int64'}).collect()


@pytest.mark.parametrize(
    'function',
    [
        'count',
        'n_unique',
        'sum',
        'mean',
        'median',
        'min',
        'max',
        'std',
        'first',
        'last',
    ],
)
def test_aggregations(function):
    result = transform(
        'aggregate',
        [frame()],
        {
            'groupBy': ['group'],
            'aggregations': [{'column': 'x', 'function': function, 'alias': 'result'}],
            'orderBy': ['id'],
        },
    ).collect()
    assert result.height == 2
    assert result.columns == ['group', 'result']


@pytest.mark.parametrize(
    'action',
    [
        'lag',
        'lead',
        'rank',
        'dense_rank',
        'cum_sum',
        'cum_min',
        'cum_max',
        'cum_prod',
        'cum_count',
        'rolling_mean',
    ],
)
def test_windows(action):
    result = transform(
        'window',
        [frame()],
        {
            'column': 'id',
            'alias': 'result',
            'orderBy': ['id'],
            'groupBy': ['group'],
            'action': action,
            'size': 2,
        },
    ).collect()
    assert result['id'].to_list() == [1, 2, 3, 4]
    if action == 'lag':
        assert result['result'].to_list() == [None, None, 1, 2]
    if action == 'rolling_mean':
        assert result['result'].to_list() == [None, None, 2.0, 3.0]


def test_pivot_union_and_explode():
    result = transform(
        'pivot',
        [frame()],
        {
            'on': 'group',
            'index': ['id'],
            'values': 'x',
            'onValues': ['a', 'b'],
            'aggregate': 'sum',
        },
    )
    assert result.collect_schema().names() == ['id', 'a', 'b']
    assert result.collect().height == 4
    with pytest.raises(ValueError, match='onValues'):
        transform('pivot', [frame()], {'on': 'group', 'index': ['id'], 'values': 'x'})
    assert transform('union', [frame(), frame()], {}).collect().height == 8
    assert (
        transform(
            'union',
            [frame(), pl.DataFrame({'extra': [1]}).lazy()],
            {'mode': 'diagonal'},
        )
        .collect()
        .height
        == 5
    )
    source = pl.DataFrame({'list': [[1, 2], [3]]}).lazy()
    assert transform('explode', [source], {'columns': ['list']}).collect()[
        'list'
    ].to_list() == [1, 2, 3]


def test_graph_cycle_disconnection_and_node_errors(monkeypatch):
    definition = {
        'nodes': [
            {
                'id': 'source',
                'operation': 'extract',
                'parameters': {'datasetId': 'c'},
            },
            {
                'id': 'bad',
                'operation': 'select',
                'parameters': {'columns': ['missing']},
            },
        ],
        'edges': [{'source': 'source', 'target': 'bad', 'port': 'input'}],
        'output': 'bad',
    }
    monkeypatch.setattr('studio.etl_graph.pl.scan_parquet', lambda *_: frame())
    monkeypatch.setattr('studio.etl_graph.dataset_path', lambda *_: 'fixture.parquet')
    with pytest.raises(ValueError, match='Node bad'):
        compile_graph(definition, {'c': {}})
    definition['edges'].append({'source': 'bad', 'target': 'source', 'port': 'input'})
    with pytest.raises(ValueError, match='cycle'):
        graph_order(definition)
    definition['edges'] = []
    definition['output'] = 'source'
    with pytest.raises(ValueError, match='disconnected'):
        compile_graph(definition, {'c': {}})
    result, disconnected = compile_graph(definition, {'c': {}}, 'source')
    assert result.collect().height == 4 and disconnected == ['bad']


@pytest.mark.parametrize(
    ('op', 'args', 'expected'),
    [
        ('add', [2, 3], 5),
        ('subtract', [5, 2], 3),
        ('multiply', [2, 3], 6),
        ('divide', [6, 2], 3),
        ('modulo', [7, 3], 1),
        ('power', [2, 3], 8),
        ('round', [1.234, 2], 1.23),
        ('coalesce', [None, 4], 4),
        ('in', [2, [1, 2, 3]], True),
        ('or', [False, True], True),
        ('eq', [2, 2], True),
        ('ne', [2, 3], True),
        ('gt', [3, 2], True),
        ('ge', [2, 2], True),
        ('lt', [2, 3], True),
        ('le', [2, 2], True),
    ],
)
def test_expression_operations(op, args, expected):
    from studio.etl_expressions import expression

    result = pl.select(
        expression({'op': op, 'args': [{'literal': value} for value in args]})
    ).item()
    assert result == expected


@pytest.mark.parametrize(
    'function',
    [
        'count',
        'n_unique',
        'sum',
        'mean',
        'median',
        'min',
        'max',
        'std',
        'first',
        'last',
    ],
)
def test_pivot_aggregations(function):
    result = transform(
        'pivot',
        [frame()],
        {
            'on': 'group',
            'index': ['id'],
            'values': 'x',
            'onValues': ['a', 'b'],
            'aggregate': function,
            'orderBy': ['id'],
        },
    )
    assert result.collect_schema().names() == ['id', 'a', 'b']
    assert result.collect().height == 4


def test_boolean_text_cast_has_explicit_strict_values():
    source = pl.DataFrame({'value': ['true', 'FALSE', '1', '0', None]}).lazy()
    result = transform(
        'cast', [source], {'columns': ['value'], 'dtype': 'Boolean'}
    ).collect()
    assert result['value'].to_list() == [True, False, True, False, None]
    with pytest.raises(pl.exceptions.InvalidOperationError):
        transform(
            'cast',
            [pl.DataFrame({'value': ['unknown']}).lazy()],
            {'columns': ['value'], 'dtype': 'Boolean'},
        ).collect()


def test_catalog_refresh_preserves_operation_contracts():
    from studio.etl_catalog import etl_catalog, parameters

    catalog = {item['operation']: item for item in etl_catalog()}
    assert len(catalog) == 22
    assert catalog['custom_function']['label'] == 'Funzione Custom'
    assert {
        key: catalog[key]['label'] for key in ('extract', 'select', 'date', 'union')
    } == {
        'extract': 'Estrai',
        'select': 'Seleziona colonne',
        'date': 'Trasforma datetime',
        'union': 'Append',
    }
    assert parameters('select', {'columns': [' x ', 'id']}) == {
        'columns': [' x ', 'id']
    }
    assert parameters('union', {}) == {'mode': 'vertical'}
