"""Schema analysis must preserve valid branches without ever collecting data."""

import polars as pl
import pytest
from studio.etl_analysis import analyze_graph
from studio.etl_graph import compile_graph


def node(identifier, operation, parameters=None, **extra):
    return {
        'id': identifier,
        'operation': operation,
        'parameters': parameters or {},
        **extra,
    }


def edge(source, target, port='input'):
    return {
        'id': source + target + port,
        'source': source,
        'target': target,
        'port': port,
    }


@pytest.fixture
def datasets(tmp_path, monkeypatch):
    path = tmp_path / 'source.parquet'
    pl.DataFrame(
        {
            'id': [1, 2],
            'x': [2.0, 3.0],
            'group': ['a', 'b'],
            'text': ['2025-01-01', '2025-01-02'],
            'list': [[1], [2]],
        }
    ).write_parquet(path)
    monkeypatch.setattr('studio.etl_analysis.dataset_path', lambda _: path)
    monkeypatch.setattr('studio.etl_graph.dataset_path', lambda _: path)
    return {'dataset': {'id': 'version'}}


@pytest.mark.parametrize(
    ('operation', 'params'),
    [
        ('select', {'columns': ['x', 'id']}),
        ('drop', {'columns': ['text']}),
        ('rename', {'mapping': [{'from': 'x', 'to': ' exact name '}]}),
        ('cast', {'columns': ['x'], 'dtype': 'String'}),
        ('filter', {'predicate': {'literal': False}}),
        ('calculate', {'alias': 'computed', 'expression': {'column': 'x'}}),
        ('drop_nulls', {'columns': ['x']}),
        ('fill', {'columns': ['x'], 'value': 0}),
        ('text', {'column': 'text', 'alias': 'lower', 'action': 'lower'}),
        ('date', {'column': 'text', 'alias': 'date', 'action': 'parse'}),
        ('sort', {'columns': ['x']}),
        ('slice', {'orderBy': ['id']}),
        ('unique', {'columns': ['x'], 'orderBy': ['id']}),
        (
            'aggregate',
            {
                'groupBy': ['group'],
                'aggregations': [{'column': 'x', 'function': 'sum', 'alias': 'sum'}],
            },
        ),
        (
            'pivot',
            {'index': ['id'], 'on': 'group', 'values': 'x', 'onValues': ['a', 'b']},
        ),
        ('unpivot', {'index': ['id'], 'columns': ['x']}),
        ('explode', {'columns': ['list']}),
        ('window', {'column': 'x', 'alias': 'previous', 'orderBy': ['id']}),
    ],
)
def test_analysis_matches_execution_schema_without_collecting(
    datasets, monkeypatch, operation, params
):
    definition = {
        'nodes': [
            node('source', 'extract', {'datasetId': 'dataset'}),
            node('operation', operation, params),
        ],
        'edges': [edge('source', 'operation')],
        'output': 'operation',
    }
    expected = compile_graph(definition, datasets)[0].collect_schema()

    def forbidden(*args, **kwargs):
        pytest.fail('Schema analysis materialized rows')

    monkeypatch.setattr(pl.LazyFrame, 'collect', forbidden)
    monkeypatch.setattr(pl.LazyFrame, 'sink_parquet', forbidden)
    result = analyze_graph(definition, datasets)
    assert result['nodes']['operation']['issue'] is None
    assert result['nodes']['operation']['output'] == [
        {'name': name, 'type': str(dtype)} for name, dtype in expected.items()
    ]
    assert result['inputVersions'] == {'dataset': 'version'}


@pytest.mark.parametrize(
    'how', ['inner', 'left', 'right', 'full', 'semi', 'anti', 'cross', 'asof']
)
@pytest.mark.parametrize('coalesce', [True, False])
def test_join_collision_schema_uses_polars_rules(datasets, how, coalesce):
    definition = {
        'nodes': [
            node('source', 'extract', {'datasetId': 'dataset'}),
            node(
                'join',
                'join',
                {'how': how, 'leftOn': ['id'], 'rightOn': ['id'], 'coalesce': coalesce},
            ),
        ],
        'edges': [edge('source', 'join', 'left'), edge('source', 'join', 'right')],
        'output': 'join',
    }
    expected = compile_graph(definition, datasets)[0].collect_schema()
    result = analyze_graph(definition, datasets)['nodes']['join']
    assert result['issue'] is None
    assert [column['name'] for column in result['output']] == expected.names()
    assert [item['port'] for item in result['inputs']] == ['left', 'right']


def test_incomplete_nodes_keep_inputs_and_only_block_descendants(datasets):
    definition = {
        'nodes': [
            node('source', 'extract', {'datasetId': 'dataset'}),
            node('bad', 'select', {'columns': ['missing']}),
            node('child', 'drop', {'columns': ['x']}),
            node('draft', 'select', configured=False),
            node('valid', 'select', {'columns': ['id']}),
            node('cycle-a', 'select'),
            node('cycle-b', 'select'),
        ],
        'edges': [
            edge('source', 'bad'),
            edge('bad', 'child'),
            edge('source', 'draft'),
            edge('source', 'valid'),
            edge('cycle-a', 'cycle-b'),
            edge('cycle-b', 'cycle-a'),
        ],
        'output': 'child',
    }
    nodes = analyze_graph(definition, datasets)['nodes']
    assert nodes['valid']['output'] == [{'name': 'id', 'type': 'Int64'}]
    assert nodes['bad']['inputs'][0]['columns'] == nodes['source']['output']
    assert nodes['draft']['inputs'][0]['columns'] == nodes['source']['output']
    for name in ['bad', 'child', 'draft', 'cycle-a', 'cycle-b']:
        assert nodes[name]['issue'] and nodes[name]['output'] is None


def test_empty_sources_and_union(tmp_path, monkeypatch):
    path = tmp_path / 'empty.parquet'
    pl.DataFrame(schema={' empty ': pl.Int64}).write_parquet(path)
    monkeypatch.setattr('studio.etl_analysis.dataset_path', lambda _: path)
    definition = {
        'nodes': [
            node('source', 'extract', {'datasetId': 'dataset'}),
            node('union', 'union'),
        ],
        'edges': [edge('source', 'union'), edge('source', 'union')],
        'output': 'union',
    }
    result = analyze_graph(definition, {'dataset': {'id': 'empty'}})
    assert result['nodes']['union']['output'] == [{'name': ' empty ', 'type': 'Int64'}]


def test_invalid_extract_parameters_block_only_their_branch(datasets):
    definition = {
        'nodes': [
            node('source', 'extract', {'datasetId': 'dataset'}),
            node('invalid', 'extract', {'datasetId': 'dataset', 'path': 'ignored'}),
            node('child', 'select', {'columns': ['id']}),
        ],
        'edges': [edge('invalid', 'child')],
        'output': 'child',
    }
    result = analyze_graph(definition, datasets)['nodes']
    assert result['source']['output']
    assert result['invalid']['output'] is None
    assert result['invalid']['issue'] == 'Extract requires only datasetId'
    assert result['child']['output'] is None


def test_schema_subprocess_import_does_not_load_machine_learning_stack():
    import subprocess
    import sys

    result = subprocess.run(
        [
            sys.executable,
            '-c',
            "import sys; import studio.etl_execution; assert 'empml' not in sys.modules; assert 'sklearn' not in sys.modules",
        ],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert result.returncode == 0, result.stderr


def test_reordered_steps_keep_parameters_and_report_invalid_input(datasets):
    definition = {
        'nodes': [
            node('source', 'extract', {'datasetId': 'dataset'}),
            node('rename', 'rename', {'mapping': [{'from': 'x', 'to': 'value'}]}),
            node('select', 'select', {'columns': ['value']}),
        ],
        'edges': [edge('source', 'rename'), edge('rename', 'select')],
        'output': 'select',
    }
    assert analyze_graph(definition, datasets)['nodes']['select']['issue'] is None
    definition['edges'] = [edge('source', 'select'), edge('select', 'rename')]
    definition['output'] = 'rename'
    result = analyze_graph(definition, datasets)['nodes']
    assert result['select']['issue']
    assert result['select']['output'] is None
    assert result['select']['inputs'][0]['columns'] == result['source']['output']
    assert definition['nodes'][2]['parameters'] == {'columns': ['value']}


def test_preview_ancestry_before_and_after_merge_excludes_independent_flows(datasets):
    definition = {
        'nodes': [
            node('left', 'extract', {'datasetId': 'dataset'}),
            node('right', 'extract', {'datasetId': 'dataset'}),
            node('independent', 'extract', {'datasetId': 'unavailable'}),
            node('merge', 'union'),
            node('later', 'select', {'columns': ['missing']}),
        ],
        'edges': [
            edge('left', 'merge'),
            edge('right', 'merge'),
            edge('merge', 'later'),
        ],
        'output': None,
    }
    result, excluded = compile_graph(definition, datasets, 'left')
    assert result.collect().height == 2
    assert set(excluded) == {'right', 'independent', 'merge', 'later'}
    result, excluded = compile_graph(definition, datasets, 'merge')
    assert result.collect().height == 4
    assert set(excluded) == {'independent', 'later'}
    with pytest.raises(ValueError, match='output'):
        compile_graph(definition, datasets)
