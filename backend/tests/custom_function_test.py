"""Static validation and shared compiler contracts for ordered custom inputs."""

import polars as pl
import pytest
from studio.custom_code import CodeError, execute, inspect_code, validate
from studio.db import DATA_DIR
from studio.etl_analysis import analyze_graph
from studio.etl_graph import compile_graph, node_inputs


def bindings(names):
    return [
        {'edgeId': f'edge-{index}', 'argument': name}
        for index, name in enumerate(names)
    ]


@pytest.mark.parametrize(
    'code',
    [
        'async def f(a): return a',
        'def f(a): break',
        'def f(a): await a',
        'def f(a): nonlocal missing',
        '@staticmethod\ndef f(a): return a',
        'def f(a=None): return a',
        'def f(*a): return a',
        'def f(**a): return a',
        'def f(*, a): return a',
        'def f(b): return b',
        'import os\ndef f(a): return a',
        'def f(a):\n return a\ndef g(): pass',
    ],
)
def test_invalid_contracts(code):
    with pytest.raises(CodeError):
        validate(code, bindings(['a']))


def test_static_validation_never_executes_and_reports_positions(tmp_path):
    marker = tmp_path / 'executed'
    code = f'def renamed(a: open({str(marker)!r}, "w")):\n    raise RuntimeError("not executed")'
    validate(code, bindings(['a']))
    assert not marker.exists()
    with pytest.raises(CodeError) as error:
        validate('def f(a):\n    return (', bindings(['a']))
    assert error.value.line == 2
    assert error.value.column > 1
    with pytest.raises(CodeError, match='64 KiB'):
        validate('x' * 65537, bindings(['a']))


def test_formatting_is_static_and_signature_checked():
    result = inspect_code(
        'def renamed(a):\n return a.select( "x" )', bindings(['a']), True
    )
    assert result['error'] is None
    assert '    return a.select("x")' in result['code']
    assert inspect_code('def f(b): return b', bindings(['a']))['error']['line'] == 1


@pytest.mark.parametrize('result', ['None', 'a.collect()', '(a, a)', '3'])
def test_runtime_requires_lazyframe(monkeypatch, result):
    monkeypatch.setenv('STUDIO_ETL_ISOLATED', '1')
    with pytest.raises(ValueError, match='must return a pl.LazyFrame'):
        execute(
            [pl.DataFrame({'x': [1]}).lazy()],
            {'code': f'def f(a): return {result}', 'inputs': bindings(['a'])},
        )


def test_trusted_process_cannot_execute_custom():
    with pytest.raises(ValueError, match='isolated ETL container'):
        execute([], {'code': 'def f(): pass', 'inputs': []})


@pytest.mark.parametrize('count', [1, 2, 3])
def test_shared_compiler_schema_order_and_downstream_failures(monkeypatch, count):
    monkeypatch.setenv('STUDIO_ETL_ISOLATED', '1')
    path = DATA_DIR / 'custom-test.parquet'
    pl.DataFrame({'x': [1, 2]}).write_parquet(path)
    names = [f'dataflow_{index}' for index in range(count)]
    nodes = [
        {'id': name, 'operation': 'extract', 'parameters': {'datasetId': 'dataset'}}
        for name in names
    ]
    inputs = bindings(names)
    custom = {
        'id': 'custom',
        'operation': 'custom_function',
        'parameters': {
            'inputs': inputs,
            'code': f'def renamed({", ".join(names)}):\n    return pl.concat([{", ".join(names)}])',
        },
    }
    edges = [
        {
            'id': item['edgeId'],
            'source': item['argument'],
            'target': 'custom',
            'port': 'input',
        }
        for item in inputs
    ]
    definition = {
        'version': 2,
        'nodes': [*nodes, custom],
        'edges': list(reversed(edges)),
        'output': 'custom',
    }
    datasets = {'dataset': {'id': 'version', 'path': path.name}}
    assert node_inputs(custom, definition['edges']) == names
    frame, _ = compile_graph(definition, datasets)
    assert frame.collect()['x'].to_list() == [1, 2] * count
    assert analyze_graph(definition, datasets)['nodes']['custom']['output'] == [
        {'name': 'x', 'type': 'Int64'}
    ]
    custom['parameters']['code'] = (
        f'def f({", ".join(names)}):\n    raise ValueError("failure")'
    )
    definition['nodes'].append(
        {'id': 'downstream', 'operation': 'select', 'parameters': {'columns': ['x']}}
    )
    definition['edges'].append(
        {'id': 'tail', 'source': 'custom', 'target': 'downstream', 'port': 'input'}
    )
    result = analyze_graph(definition, datasets)
    assert 'failure' in result['nodes']['custom']['issue']
    assert 'upstream' in result['nodes']['downstream']['issue']


def test_edge_bindings_must_be_complete_and_distinct():
    node = {
        'operation': 'custom_function',
        'parameters': {'inputs': bindings(['a', 'b'])},
    }
    with pytest.raises(ValueError, match='incoming edges'):
        node_inputs(node, [{'id': 'edge-0', 'source': 'a', 'port': 'input'}])


def test_worker_recovery_cancels_only_its_custom_requests(tmp_path, monkeypatch):
    import json

    from studio import etl_isolation

    monkeypatch.setattr(etl_isolation, 'DATA_DIR', tmp_path)
    for identifier in ['interrupted', 'other']:
        path = tmp_path / 'etl-isolation' / 'run' / identifier
        path.mkdir(parents=True)
        (path / 'running.json').write_text(json.dumps({'jobId': identifier}))
    etl_isolation.cancel_job_requests('interrupted')
    assert (tmp_path / 'etl-isolation/run/interrupted/cancel').exists()
    assert not (tmp_path / 'etl-isolation/run/other/cancel').exists()
