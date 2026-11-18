"""Real Docker isolation checks, invoked only by the isolated manager integration suite."""

import os
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import polars as pl
import pytest
from studio.db import DATA_DIR
from studio.etl_isolation import isolated_execute

pytestmark = pytest.mark.skipif(
    os.environ.get('STUDIO_ETL_CONTAINER_TESTS') != '1',
    reason='Requires the isolated Docker manager fixture',
)


def job(code='return a', count=1):
    identifier = uuid4().hex
    path = DATA_DIR / 'etl-test-inputs' / f'{identifier}.parquet'
    path.parent.mkdir(exist_ok=True)
    pl.DataFrame({'x': [1, 2, 3]}).write_parquet(path)
    names = ['a', 'b', 'c'][:count]
    nodes = [
        {'id': name, 'operation': 'extract', 'parameters': {'datasetId': name}}
        for name in names
    ]
    inputs = [{'edgeId': f'edge-{name}', 'argument': name} for name in names]
    nodes.append(
        {
            'id': 'custom',
            'operation': 'custom_function',
            'parameters': {
                'inputs': inputs,
                'code': f'def f({", ".join(names)}):\n    '
                + code.replace('\n', '\n    '),
            },
        }
    )
    return {
        'id': identifier,
        'connectors': {},
        'nodeId': 'custom',
        'issues': {},
        'configuration': {
            'id': identifier,
            'projectId': 'isolated-test',
            'definition': {
                'version': 2,
                'nodes': nodes,
                'edges': [
                    {
                        'id': f'edge-{name}',
                        'source': name,
                        'target': 'custom',
                        'port': 'input',
                    }
                    for name in names
                ],
                'output': 'custom',
            },
        },
        'datasets': {
            name: {'id': identifier, 'path': str(path.relative_to(DATA_DIR))}
            for name in names
        },
        'output': {
            'path': f'etl-test-output/{identifier}/data.parquet',
            'projectDatasetId': identifier,
        },
    }


@pytest.mark.parametrize('count', [1, 2, 3])
def test_real_schema_preview_and_parquet(count):
    names = ['a', 'b', 'c'][:count]
    request = job(f'return pl.concat([{", ".join(names)}])', count)
    schema = isolated_execute(request, 'etl-schemas')
    preview = isolated_execute(request, 'etl-preview')
    result = isolated_execute(request, 'etl-run')
    assert (
        schema['nodes']['custom']['output'] == preview['columns'] == result['columns']
    )
    assert result['rows'] == count * 3
    assert (
        pl.read_parquet(DATA_DIR / result['path'])['x'].to_list() == [1, 2, 3] * count
    )


def test_no_foreign_data_network_credentials_or_control_socket():
    code = """import os, socket
from pathlib import Path
assert not Path('/data/studio.sqlite').exists()
assert not Path('/var/run/docker.sock').exists()
assert not Path('/environments').exists()
assert not any('SECRET' in key or 'TOKEN' in key for key in os.environ)
assert len(list(Path('/inputs').glob('*.parquet'))) == 1
try:
    socket.create_connection(('1.1.1.1', 80), timeout=1)
except OSError:
    pass
else:
    raise AssertionError('Network is available')
try:
    Path('/inputs/unauthorized').write_text('bad')
except OSError:
    pass
else:
    raise AssertionError('Inputs are writable')
return a"""
    assert isolated_execute(job(code), 'etl-preview')['rows'] == [
        {'x': 1},
        {'x': 2},
        {'x': 3},
    ]


def test_timeout_kills_children_and_lanes_are_independent(monkeypatch):
    monkeypatch.setenv('ETL_TIMEOUT_SECONDS', '15')
    slow = job(
        'import subprocess, time\nsubprocess.Popen(["python", "-c", "import time; time.sleep(120)"])\ntime.sleep(120)\nreturn a'
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        pending = pool.submit(isolated_execute, slow, 'etl-run')
        time.sleep(1)
        result = isolated_execute(job(), 'etl-preview')
        assert result['rows']
        assert not pending.done()
        with pytest.raises((TimeoutError, ValueError), match='timeout'):
            pending.result()
    assert isolated_execute(job(), 'etl-run')['rows'] == 3


def test_memory_failure_does_not_publish_output():
    request = job('data = bytearray(2 * 1024**3)\nreturn a')
    with pytest.raises(ValueError, match='memory|process failed'):
        isolated_execute(request, 'etl-run')
    assert not (DATA_DIR / request['output']['path']).exists()


def test_failed_custom_run_retains_previous_dataset_version():
    from studio.db import Record, insert_record, session
    from studio.etl_execution import process_etl

    request = job('return None')
    previous = request['datasets']['a']
    dataset_id = request['output']['projectDatasetId']
    previous['id'] = 'previous-' + dataset_id
    with session() as db:
        insert_record(
            db,
            Record(
                id=previous['id'], kind='dataset', data=previous, parent_id=dataset_id
            ),
        )
        insert_record(
            db,
            Record(
                id=dataset_id,
                kind='project-dataset',
                data={'currentVersionId': previous['id']},
            ),
        )
        insert_record(
            db,
            Record(
                id=request['id'] + '-job',
                kind='etl-run',
                data={**request, 'status': 'running'},
            ),
        )
    request['id'] += '-job'
    process_etl(request, 'etl-run')
    with session() as db:
        assert db.get(Record, request['id']).data['status'] == 'failed'
        assert db.get(Record, dataset_id).data['currentVersionId'] == previous['id']
    assert pl.read_parquet(DATA_DIR / previous['path'])['x'].to_list() == [1, 2, 3]
    assert not (DATA_DIR / request['output']['path']).exists()


def test_trained_pipeline_and_custom_function_share_only_readonly_selected_inputs():
    import joblib
    from studio.pipelines.training import train
    from studio.schemas import PipelineInput

    request = job(
        "from pathlib import Path\nmodels = list(Path('/inputs').glob('*.joblib'))\nassert len(models) == 1\ntry:\n    models[0].write_bytes(b'bad')\nexcept OSError:\n    pass\nelse:\n    raise AssertionError('Model is writable')\nreturn a"
    )
    source = request['datasets']['a']
    frame = pl.DataFrame({'x': [1, 2, 3], 'y': [2, 4, 6]})
    frame.write_parquet(DATA_DIR / source['path'])
    run = {
        'id': request['id'] + '-model',
        'pipelineId': request['id'],
        'problem': 'regression',
        'targetVariable': 'y',
        'configuration': PipelineInput(
            modelAlgorithm='LinearRegression', features=['x']
        ).model_dump(),
    }
    result = train(source, run)
    selected = {**run, 'runId': run['id'], **result}
    request['models'] = {'predict': selected}
    definition = request['configuration']['definition']
    definition['nodes'].insert(
        1,
        {
            'id': 'predict',
            'operation': 'pipeline',
            'parameters': {
                'pipelineId': run['pipelineId'],
                'predictionColumn': 'prediction',
            },
        },
    )
    definition['edges'][0]['source'] = 'predict'
    definition['edges'].append(
        {'id': 'prediction-input', 'source': 'a', 'target': 'predict', 'port': 'input'}
    )
    preview = isolated_execute(request, 'etl-preview')
    assert [r['prediction'] for r in preview['rows']] == pytest.approx([2, 4, 6])
    published = isolated_execute(request, 'etl-run')
    assert published['rows'] == 3
    assert (
        joblib.load(DATA_DIR / result['artifact'])['configuration']
        == run['configuration']
    )
