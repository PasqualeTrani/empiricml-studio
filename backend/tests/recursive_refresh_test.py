"""Refresh graph ordering, deduplication, stable inputs and cycle rejection."""

from automation_test import drain
from automation_test import workspace as workspace
from etl_workspace_test import created, finish, setup, submit
from studio.db import session
from studio.execution_cycles import CycleRequest, launch_cycle
from studio.records import records, require
from studio.source_directories import source_root


def test_nested_shared_dependencies_refresh_once(monkeypatch):
    project, source, _, etl = setup()
    first = finish(submit(etl))['result']
    downstream = created(
        f'/projects/{project["id"]}/etls',
        {
            'name': 'Nested flow',
            'definition': {
                'nodes': [
                    {
                        'id': 'original',
                        'operation': 'extract',
                        'parameters': {'datasetId': source['id']},
                    },
                    {
                        'id': 'derived',
                        'operation': 'extract',
                        'parameters': {'datasetId': first['projectDatasetId']},
                    },
                    {'id': 'merged', 'operation': 'union', 'parameters': {}},
                ],
                'edges': [
                    {'id': 'a', 'source': 'original', 'target': 'merged'},
                    {'id': 'b', 'source': 'derived', 'target': 'merged'},
                ],
                'output': 'merged',
            },
        },
    )
    (source_root() / source['path']).write_text('id,x,y\n9,90,180\n')
    with session() as db:
        cycle = launch_cycle(
            db, downstream['id'], CycleRequest('refresh', 'recursive-refresh')
        )
        assert len(cycle['graph']['nodes']) == 4
        before = len(records(db, 'dataset-refresh', source['id']))
    drain(monkeypatch)
    with session() as db:
        completed = require(db, cycle['id']).data
        assert completed['status'] == 'completed', completed
        assert len(records(db, 'dataset-refresh', source['id'])) == before + 1
        snapshot = require(
            db, completed['nodes'][completed['graph']['root']]['versionId']
        ).data
        assert snapshot['rows'] == 2
        assert len(set(snapshot['provenance']['inputVersions'].values())) == 2


def test_dataset_cycle_and_upstream_failure(monkeypatch):
    _, source, _, etl = setup()
    source_root().joinpath(source['path']).unlink()
    with session() as db:
        cycle = launch_cycle(db, etl['id'], CycleRequest('refresh', 'missing-upstream'))
    drain(monkeypatch)
    with session() as db:
        assert require(db, cycle['id']).data['status'] == 'failed'
        assert not records(db, 'etl-run', etl['id'])
        import pytest
        from studio.db import update
        from studio.dependency_graph import GraphBuilder

        update(require(db, source['id']), origin='etl', source={'etlId': etl['id']})
        with pytest.raises(ValueError, match='cycle'):
            GraphBuilder(db, etl['projectId']).graph('etl', etl['id'])


def test_five_sources_and_concurrent_requests_share_only_active_work(monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    from dataset_fixture_test import materialize
    from etl_workspace_test import client
    from studio.orchestration import advance

    project = created('/projects', {'name': 'Five sources'})
    datasets = [
        materialize(client, project, f'source-{i}.csv', f'x,y\n{i},{i * 2}\n')
        for i in range(5)
    ]
    nodes = [
        {
            'id': str(i),
            'operation': 'extract',
            'parameters': {'datasetId': dataset['projectDatasetId']},
        }
        for i, dataset in enumerate(datasets)
    ]
    nodes.append({'id': 'combined', 'operation': 'union', 'parameters': {}})
    edges = [{'id': str(i), 'source': str(i), 'target': 'combined'} for i in range(5)]
    etl = created(
        f'/projects/{project["id"]}/etls',
        {
            'name': 'All sources',
            'definition': {'nodes': nodes, 'edges': edges, 'output': 'combined'},
        },
    )
    path = f'/api/v1/resources/{etl["id"]}/executions/refresh'
    with ThreadPoolExecutor(max_workers=2) as pool:
        accepted = list(
            pool.map(
                lambda _: client.post(path, json={'requestId': 'same-request'}),
                range(2),
            )
        )
    assert all(response.status_code == 202 for response in accepted)
    assert accepted[0].json()['id'] == accepted[1].json()['id']
    other = client.post(path, json={'requestId': 'other-request'})
    assert other.status_code == 202
    with session() as db:
        advance(db)
        cycles = records(db, 'execution-cycle')
        assert len(cycles) == 2
        assert cycles[0].data['nodes'] == cycles[1].data['nodes']
    drain(monkeypatch)
    with session() as db:
        for dataset in datasets:
            assert len(records(db, 'dataset-refresh', dataset['projectDatasetId'])) == 2
        assert all(
            c.data['status'] == 'completed' for c in records(db, 'execution-cycle')
        )
