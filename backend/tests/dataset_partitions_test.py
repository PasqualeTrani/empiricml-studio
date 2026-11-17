"""Partition publication, immutable selections, recovery and UTC scheduling."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import polars as pl
import pytest
from etl_workspace_test import client, created
from etl_workspace_test import workspace as workspace
from studio.dataset_paths import dataset_path
from studio.dataset_settings import DatasetSelection, DatasetSettings
from studio.db import insert, now, session, update
from studio.etl_execution import materialize_output, process_etl
from studio.project_datasets import (
    configure,
    logical_path,
    output_snapshot,
    publish,
    reconcile,
    recover_storage,
    snapshot,
    tree_root,
)
from studio.records import require
from studio.scheduler import tick


def output(mode='none', granularity='day'):
    project = created('/projects', {'name': 'Partition project'})
    response = created(
        f'/projects/{project["id"]}/datasets',
        {
            'name': 'Partition data',
            'code': 'def main():\n    return None',
            'datasetSettings': {'partitionMode': mode, 'granularity': granularity},
        },
    )
    return project['id'], response['dataset']['id']


def generation(identifier, values, started='2026-12-31T23:59:59+00:00'):
    with session() as db:
        dataset = require(db, identifier)
        out = output_snapshot(db, dataset.data)
        job = insert(
            db,
            'datascript-run',
            {
                'configuration': {
                    'id': dataset.data['source']['datascriptId'],
                    'name': dataset.data['name'],
                    'projectId': dataset.parent_id,
                },
                'output': out,
                'status': 'running',
                'startedAt': started,
                'connectors': {},
                'projectFiles': {},
            },
            dataset.data['source']['datascriptId'],
        )
    result = materialize_output(
        pl.DataFrame({'value': values}, schema={'value': pl.Int64}).lazy(),
        job,
        'datascript-run',
    )
    with session() as db:
        result = publish(db, job, result)
        update(
            require(db, job['id']), status='completed', result=result, finishedAt=now()
        )
    return result


@pytest.mark.parametrize(
    'granularity,expected',
    [
        ('year', '2027'),
        ('month', '2027/01'),
        ('day', '2027/01/01'),
        ('hour', '2027/01/01/00'),
        ('minute', '2027/01/01/00/00'),
    ],
)
def test_temporal_paths_use_actual_utc_start(granularity, expected):
    config = DatasetSettings(partitionMode='time', granularity=granularity).model_dump()
    assert (
        logical_path(config, [], '2026-12-31T19:00:05-05:00')
        == expected + '/data.parquet'
    )


def test_versions_are_numeric_ordered_and_all_concatenates_without_deduplication():
    project, identifier = output('version')
    for value in range(1, 12):
        generation(identifier, [value, value])
    with session() as db:
        latest = snapshot(db, project, DatasetSelection(projectDatasetId=identifier))
        all_data = snapshot(
            db, project, DatasetSelection(projectDatasetId=identifier, readMode='all')
        )
        assert pl.read_parquet(dataset_path(latest))['value'].to_list() == [11, 11]
        assert pl.read_parquet(dataset_path(all_data))['value'].to_list() == [
            i for i in range(1, 12) for _ in range(2)
        ]
        assert [p['logicalPath'] for p in all_data['files']] == [
            f'v{i}/data.parquet' for i in range(1, 12)
        ]


def test_overwrite_preserves_creation_time_snapshot_and_other_periods():
    project, identifier = output('time', 'minute')
    original = generation(identifier, [1])
    generation(identifier, [2], '2027-01-01T00:00:00+00:00')
    with session() as db:
        before = require(db, identifier).data['partitions']
        all_data = snapshot(
            db, project, DatasetSelection(projectDatasetId=identifier, readMode='all')
        )
    generation(identifier, [3, 4])
    with session() as db:
        dataset = require(db, identifier)
        after = dataset.data['partitions']
        assert len(after) == 2
        assert after[0]['createdAt'] == before[0]['createdAt']
        assert after[0]['updatedAt'] > before[0]['updatedAt']
        assert after[1] == before[1]
        assert dataset.data['currentVersionId'] == after[-1]['versionId']
        reconcile(db, dataset)
        root = tree_root(db, dataset)
        assert sum(p.stat().st_size for p in root.rglob('*.parquet')) == sum(
            p['sizeBytes'] for p in after
        )
    assert pl.read_parquet(dataset_path(original))['value'].to_list() == [1]
    assert pl.read_parquet(dataset_path(all_data))['value'].to_list() == [1, 2]


def test_unpartitioned_tree_recovery_and_unpublished_orphans():
    _, identifier = output()
    original = generation(identifier, [1])
    with session() as db:
        record = require(db, identifier)
        reconcile(db, record)
        root = tree_root(db, record)
        assert pl.read_parquet(root / 'data.parquet')['value'].to_list() == [1]
    current = generation(identifier, [2])
    orphan = dataset_path(current).parent.parent / 'orphan' / 'data.parquet'
    orphan.parent.mkdir()
    orphan.write_bytes(b'partial result')
    recover_storage()
    assert not orphan.exists()
    assert pl.read_parquet(root / 'data.parquet')['value'].to_list() == [2]
    assert dataset_path(original).is_file()
    assert len(list(root.rglob('*.parquet'))) == 1


def test_failed_publication_does_not_consume_a_version(monkeypatch):
    _, identifier = output('version')
    first = generation(identifier, [1])
    with session() as db:
        record = require(db, identifier)
        job = insert(
            db,
            'datascript-run',
            {
                'configuration': {},
                'connectors': {},
                'output': output_snapshot(db, record.data),
                'status': 'running',
                'startedAt': now(),
            },
            record.data['source']['datascriptId'],
        )

    def failure(*_):
        raise ValueError('Producer failed')

    monkeypatch.setattr('studio.etl_execution.controlled_execute', failure)
    process_etl(job, 'datascript-run')
    generation(identifier, [2])
    with session() as db:
        assert require(db, job['id']).data['status'] == 'failed'
        assert [
            p['logicalPath'] for p in require(db, identifier).data['partitions']
        ] == ['v1/data.parquet', 'v2/data.parquet']
    assert dataset_path(first).exists()


def test_preview_selects_latest_or_exact_current_partition():
    _, identifier = output('version')
    first = generation(identifier, [])
    for number in range(2, 11):
        generation(identifier, list(range(number)))
    sample = client.get(f'/api/v1/project-datasets/{identifier}/preview').json()
    assert sample['logicalPath'] == 'v10/data.parquet'
    assert len(sample['rows']) == 5
    empty = client.get(
        f'/api/v1/project-datasets/{identifier}/preview',
        params={'versionId': first['id']},
    ).json()
    assert empty['logicalPath'] == 'v1/data.parquet'
    assert empty['rows'] == []
    assert empty['columns'] == [{'name': 'value', 'type': 'Int64'}]
    _, foreign = output()
    version = generation(foreign, [1])
    assert (
        client.get(
            f'/api/v1/project-datasets/{identifier}/preview',
            params={'versionId': version['id']},
        ).status_code
        == 404
    )


def test_schema_incompatibility_names_partitions_and_ownership_is_enforced():
    project, identifier = output('version')
    generation(identifier, [1])
    latest = generation(identifier, [2])
    with session() as db:
        update(require(db, latest['id']), columns=[{'name': 'value', 'type': 'String'}])
        with pytest.raises(ValueError, match='v1/data.parquet, v2/data.parquet'):
            snapshot(
                db,
                project,
                DatasetSelection(projectDatasetId=identifier, readMode='all'),
            )
        with pytest.raises(ValueError, match='another project'):
            snapshot(db, 'foreign', DatasetSelection(projectDatasetId=identifier))
        with pytest.raises(Exception, match='locked'):
            configure(db, require(db, identifier), {'partitionMode': 'time'})


def test_scheduler_restart_busy_environment_and_concurrent_ticks():
    _, identifier = output()
    due = datetime(2026, 12, 1, tzinfo=timezone.utc)
    with session() as db:
        record = require(db, identifier)
        configure(db, record, {'cron': '* * * * *'})
        update(record, nextRunAt=due.isoformat())
    tick(due, restarting=True)
    events = client.get(f'/api/v1/project-datasets/{identifier}/schedule-events').json()
    assert events[0]['status'] == 'skipped'
    assert 'unavailable' in events[0]['reason']
    with session() as db:
        update(require(db, identifier), nextRunAt=due.isoformat())
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(lambda _: tick(due), range(2)))
    events = client.get(f'/api/v1/project-datasets/{identifier}/schedule-events').json()
    assert len(events) == 2
    assert events[-1]['status'] == 'skipped'
    assert 'environment' in events[-1]['reason']


@pytest.mark.parametrize('cron', ['* * * * * *', '@hourly', '99 * * * *', '0 0 31 2 *'])
def test_invalid_cron_rejected(cron):
    with pytest.raises(ValueError):
        DatasetSettings(cron=cron)


def test_extracts_select_same_dataset_with_different_modes():
    from studio.etl_graph import compile_graph
    from studio.etls import snapshot_inputs

    project, identifier = output('version')
    generation(identifier, [1])
    generation(identifier, [2])
    definition = {
        'nodes': [
            {
                'id': 'latest',
                'operation': 'extract',
                'parameters': {'datasetId': identifier},
            },
            {
                'id': 'all',
                'operation': 'extract',
                'parameters': {'datasetId': identifier, 'readMode': 'all'},
            },
            {'id': 'union', 'operation': 'union', 'parameters': {}},
        ],
        'edges': [
            {'id': 'one', 'source': 'latest', 'target': 'union', 'port': 'input'},
            {'id': 'two', 'source': 'all', 'target': 'union', 'port': 'input'},
        ],
        'output': 'union',
    }
    with session() as db:
        snapshots = snapshot_inputs(db, project, definition, None)
    assert set(snapshots) == {'latest', 'all'}
    generation(identifier, [3])
    frame, _ = compile_graph(definition, snapshots)
    assert frame.collect()['value'].to_list() == [2, 1, 2]


def test_scheduler_enqueues_once_and_skips_busy_producer():
    from datascript_fixture_test import ready_environment

    project, identifier = output()
    ready_environment(project)
    due = datetime(2026, 12, 1, tzinfo=timezone.utc)
    with session() as db:
        record = require(db, identifier)
        configure(db, record, {'cron': '* * * * *'})
        update(record, nextRunAt=due.isoformat())
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(lambda _: tick(due), range(2)))
    tick(due.replace(minute=1))
    events = client.get(f'/api/v1/project-datasets/{identifier}/schedule-events').json()
    assert [e['status'] for e in events] == ['queued', 'skipped']
    assert 'active run' in events[-1]['reason']


def test_configuration_changes_do_not_change_data_timestamp():
    _, identifier = output()
    generation(identifier, [1])
    before = client.get(f'/api/v1/project-datasets/{identifier}').json()
    response = client.put(
        f'/api/v1/project-datasets/{identifier}',
        json={
            'name': 'Renamed dataset',
            'revision': before['revision'],
            'cron': '0 0 * * *',
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()['dataUpdatedAt'] == before['dataUpdatedAt']
    assert response.json()['nextRunAt']
    assert (
        client.put(
            f'/api/v1/project-datasets/{identifier}',
            json={
                'name': 'Stale edit',
                'revision': before['revision'],
            },
        ).status_code
        == 409
    )


def test_laboratory_and_dashboard_pin_all_selected_partitions():
    from studio.dashboard.schemas import Definition
    from studio.dashboard.storage import snapshot as dashboard_snapshot

    project, identifier = output('version')
    generation(identifier, list(range(5)))
    latest = generation(identifier, list(range(5, 10)))
    lab = created(
        f'/projects/{project}/laboratories',
        {
            'name': 'All partitions lab',
            'datasetId': latest['id'],
            'datasetSelection': {'projectDatasetId': identifier, 'readMode': 'all'},
            'targetVariable': 'value',
            'problem': 'regression',
            'validationMethod': 'KFold',
            'cvFolds': 2,
            'metrics': ['RMSE'],
        },
    )
    assert lab['datasetRows'] == 10
    definition = Definition(
        datasetIds=[identifier],
        readModes={identifier: 'all'},
        pages=[{'id': 'page', 'title': 'Page'}],
    )
    with session() as db:
        dashboard = dashboard_snapshot(db, project, definition)
    generation(identifier, [10, 11])
    with session() as db:
        assert require(db, lab['datasetId']).data['rows'] == 10
        pinned = dashboard_snapshot(
            db, project, definition, {identifier: dashboard[identifier]['version']}
        )
        assert pinned == dashboard
        assert pl.read_parquet(pinned[identifier]['path']).height == 10
        assert client.delete(f'/api/v1/records/{identifier}').status_code == 409


def test_actual_start_is_recorded_once_and_controls_partition_across_completion_boundary():
    from studio.dataset_storage import record_start

    _, identifier = output('time', 'minute')
    with session() as db:
        dataset = require(db, identifier)
        job = insert(
            db,
            'datascript-run',
            {
                'configuration': {
                    'id': dataset.data['source']['datascriptId'],
                    'projectId': dataset.parent_id,
                },
                'output': output_snapshot(db, dataset.data),
                'status': 'running',
                'startedAt': '2026-12-31T23:59:00+00:00',
                'connectors': {},
            },
            dataset.data['source']['datascriptId'],
        )
    record_start(job['id'], '2027-01-01T00:00:59+00:00')
    record_start(job['id'], '2027-01-01T00:01:30+00:00')
    result = materialize_output(
        pl.DataFrame({'value': [1]}).lazy(), job, 'datascript-run'
    )
    with session() as db:
        publish(db, job, result)
        update(
            require(db, job['id']),
            status='completed',
            finishedAt='2027-01-01T00:02:30+00:00',
        )
        assert (
            require(db, identifier).data['partitions'][0]['logicalPath']
            == '2027/01/01/00/00/data.parquet'
        )


def test_startup_reconciliation_never_converts_or_removes_legacy_data():
    _, identifier = output()
    current = generation(identifier, [1])
    with session() as db:
        record = require(db, identifier)
        root = tree_root(db, record)
        legacy = root / 'versions' / 'previous' / 'legacy-data.parquet'
        legacy.parent.mkdir(parents=True)
        legacy.write_bytes(b'legacy file')
        record.data = {k: v for k, v in record.data.items() if k != 'partitions'}
    recover_storage()
    assert legacy.read_bytes() == b'legacy file'
    assert dataset_path(current).is_file()


def test_empty_latest_still_allows_nonempty_all_selection():
    project, identifier = output('version')
    generation(identifier, list(range(10)))
    latest = generation(identifier, [])
    choices = client.get('/api/v1/datasets').json()
    choice = next(d for d in choices if d['id'] == latest['id'])
    assert choice['latestVersion'] and choice['hasNonemptyPartitions']
    assert choice['rows'] == 0
    lab = created(
        f'/projects/{project}/laboratories',
        {
            'name': 'Historical nonempty lab',
            'datasetId': latest['id'],
            'datasetSelection': {'projectDatasetId': identifier, 'readMode': 'all'},
            'targetVariable': 'value',
            'problem': 'regression',
            'validationMethod': 'KFold',
            'cvFolds': 2,
            'metrics': ['RMSE'],
        },
    )
    assert lab['datasetRows'] == 10


def test_notebook_snapshot_references_enforce_ownership_and_block_deletion():
    from studio.python_notebooks import empty_document

    project, identifier = output('version')
    version = generation(identifier, [1])
    with session() as db:
        saved = insert(
            db,
            'notebook-dataset-snapshot',
            {
                'paths': [version['path']],
                'files': [],
                'rows': 1,
                'columns': version['columns'],
            },
            identifier,
        )
    document = empty_document()
    document['cells'] = [
        {
            'id': 'pinned',
            'cell_type': 'code',
            'source': '',
            'metadata': {},
            'outputs': [],
            'execution_count': None,
        }
    ]
    document['cells'][0]['metadata']['studioDataset'] = {
        'projectDatasetId': identifier,
        'snapshotId': saved['id'],
        'readMode': 'all',
    }
    body = {'title': 'Pinned snapshot', 'document': document}
    notebook = created(f'/projects/{project}/python-notebooks', body)
    other = created('/projects', {'name': 'Other notebook project'})
    assert (
        client.post(
            f'/api/v1/projects/{other["id"]}/python-notebooks', json=body
        ).status_code
        == 422
    )
    assert client.delete(f'/api/v1/records/{identifier}').status_code == 409
    assert client.delete(f'/api/v1/records/{saved["id"]}').status_code == 409
    generation(identifier, [2])
    assert dataset_path(version).is_file()
    assert (
        client.delete(f'/api/v1/python-notebooks/{notebook["id"]}').status_code == 204
    )
    assert client.delete(f'/api/v1/records/{identifier}').status_code == 204


def test_etl_draft_rename_updates_default_output_name_but_preserves_custom_name():
    project = created('/projects', {'name': 'Draft output naming'})
    body = {
        'name': 'Initial ETL',
        'definition': {'version': 2, 'nodes': [], 'edges': [], 'output': None},
    }
    etl = created(f'/projects/{project["id"]}/etls', body)
    identifier = etl['outputDatasetId']
    response = client.put(
        f'/api/v1/etls/{etl["id"]}', json={**body, 'name': 'Renamed ETL'}
    )
    assert response.status_code == 200
    dataset = client.get(f'/api/v1/project-datasets/{identifier}').json()
    assert dataset['name'] == 'Renamed ETL'
    assert dataset['dataUpdatedAt'] is None
    response = client.put(
        f'/api/v1/project-datasets/{identifier}',
        json={
            **dataset['datasetSettings'],
            'name': 'Custom output',
            'revision': dataset['revision'],
        },
    )
    assert response.status_code == 200
    response = client.put(
        f'/api/v1/etls/{etl["id"]}', json={**body, 'name': 'Another ETL name'}
    )
    assert response.status_code == 200
    assert (
        client.get(f'/api/v1/project-datasets/{identifier}').json()['name']
        == 'Custom output'
    )
