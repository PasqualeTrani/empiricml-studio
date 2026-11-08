"""Deterministic scheduling, recursive refresh and deployment integration."""

from datetime import datetime, timedelta, timezone

import polars as pl
import pytest
from sqlalchemy import delete
from studio.automation_schemas import ScheduleInput
from studio.cron import canonical, occurrences
from studio.db import Record, session, update
from studio.orchestration import advance
from studio.records import records, require
from studio.retention import cleanup_versions, lease
from studio.scheduler import publish_due, recover
from studio.schedules import get_schedule, save_schedule
from studio.worker import process_one
from workspace_test import client, enqueue, result, setup_lab

UTC = timezone.utc


@pytest.fixture(autouse=True)
def workspace(monkeypatch):
    with session() as db:
        db.execute(delete(Record))
    from studio.etl_execution import execute

    monkeypatch.setattr('studio.etl_execution.controlled_execute', execute)


@pytest.mark.parametrize(
    'value',
    ['* * * * * *', '@daily', '0 0 L * *', '0 0 * * MON', '61 * * * *', '*/0 * * * *'],
)
def test_reject_extended_or_invalid_cron(value):
    with pytest.raises(ValueError):
        canonical(value, 'UTC')


def test_cron_dst_skip_and_single_fold():
    spring = occurrences(
        '30 2 * * *', 'Europe/Rome', datetime(2026, 3, 28, 2, tzinfo=UTC), 2
    )
    assert spring == [
        datetime(2026, 3, 30, 0, 30, tzinfo=UTC),
        datetime(2026, 3, 31, 0, 30, tzinfo=UTC),
    ]
    autumn = occurrences(
        '30 2 * * *', 'Europe/Rome', datetime(2026, 10, 24, 2, tzinfo=UTC), 2
    )
    assert autumn == [
        datetime(2026, 10, 25, 0, 30, tzinfo=UTC),
        datetime(2026, 10, 26, 1, 30, tzinfo=UTC),
    ]
    assert (
        occurrences('0 0 1 * 1', 'UTC', datetime(2026, 11, 1, tzinfo=UTC), 1)[0].day
        == 2
    )
    with pytest.raises(ValueError):
        canonical('* * * * *', 'Mars/City')


def setup_deploy(problem='regression'):
    project, dataset, lab, config = setup_lab(problem)
    experiment = result(enqueue(lab, config))
    assert experiment['status'] == 'completed', experiment
    body = {
        'name': 'Training flow',
        'definition': {
            'nodes': [
                {
                    'id': 'source',
                    'operation': 'extract',
                    'parameters': {'datasetId': dataset['projectDatasetId']},
                }
            ],
            'output': 'source',
        },
    }
    response = client.post(f'/api/v1/projects/{project["id"]}/etls', json=body)
    assert response.status_code == 201, response.text
    etl = response.json()
    payload = {
        'requestId': 'deployment-request',
        'name': 'Production model',
        'experimentId': experiment['id'],
        'trainingEtlId': etl['id'],
        'inferenceEtlId': etl['id'],
        'trainingSchedule': {'cron': '0 0 * * *', 'timezone': 'UTC'},
        'inferenceSchedule': {'cron': '0 * * * *', 'timezone': 'UTC'},
    }
    response = client.post(
        f'/api/v1/projects/{project["id"]}/deployments', json=payload
    )
    assert response.status_code == 201, response.text
    return project, dataset, etl, response.json(), payload


def drain(monkeypatch):
    for _ in range(40):
        with session() as db:
            advance(db)
        for role in ['data', 'main']:
            monkeypatch.setenv('STUDIO_WORKER_ROLE', role)
            process_one()
        with session() as db:
            if not any(
                r.data['status'] in {'queued', 'running'}
                for r in records(db, 'execution-cycle')
            ):
                return
    pytest.fail('Cycles did not terminate')


@pytest.mark.parametrize('problem', ['regression', 'binary'])
def test_initial_deploy_and_frozen_pipeline(monkeypatch, problem):
    project, dataset, etl, deployment, payload = setup_deploy(problem)
    assert (
        client.delete(f'/api/v1/records/{deployment["outputDatasetId"]}').status_code
        == 409
    )
    duplicate = client.post(
        f'/api/v1/projects/{project["id"]}/deployments', json=payload
    )
    assert duplicate.json()['id'] == deployment['id']
    drain(monkeypatch)
    current = client.get(f'/api/v1/deployments/{deployment["id"]}').json()
    assert current['status'] == 'active'
    assert current['activeModelId'], current
    assert (
        client.delete(f'/api/v1/records/{current["activeModelId"]}').status_code == 409
    )
    output = client.get(
        f'/api/v1/project-datasets/{current["outputDatasetId"]}'
    ).json()['currentVersion']
    assert output['rows'] == dataset['rows']
    assert 'prediction' in [c['name'] for c in output['columns']]
    assert ('probability' in [c['name'] for c in output['columns']]) == (
        problem == 'binary'
    )
    assert output['provenance']['modelId'] == current['activeModelId']
    definition = etl['definition']
    definition['nodes'][0]['parameters']['datasetId'] = 'changed'
    assert client.put(
        f'/api/v1/etls/{etl["id"]}',
        json={'name': etl['name'], 'definition': definition},
    ).status_code in {404, 409}
    with session() as db:
        schedule = get_schedule(db, etl['id'])
        assert schedule['controlledBy'] == [deployment['id']]
        cycles = records(db, 'execution-cycle')
        assert len(cycles) == 2
        assert all(c.data['status'] == 'completed' for c in cycles)


def test_scheduler_single_pending_revision_and_restart(monkeypatch):
    project, dataset, _, _, _ = setup_deploy()
    identifier = dataset['projectDatasetId']
    clock = datetime(2026, 11, 8, tzinfo=UTC)
    with session() as db:
        schedule = save_schedule(
            db,
            (identifier, 'refresh'),
            ScheduleInput(cron='* * * * *', timezone='UTC', revision=0, paused=False),
            clock,
        )
        record = require(db, schedule['id'])
        for minutes in [1, 1, 2, 3]:
            publish_due(db, record, clock + timedelta(minutes=minutes))
        assert len(records(db, 'execution-cycle', identifier)) == 1
        assert record.data['pendingDue'] == (clock + timedelta(minutes=3)).isoformat()
        save_schedule(
            db,
            (identifier, 'refresh'),
            ScheduleInput(cron='*/5 * * * *', timezone='UTC', revision=1, paused=False),
            clock,
        )
        assert record.data['pendingDue'] is None
        accepted = records(db, 'execution-cycle', identifier)[0].data
        assert accepted['scheduleSnapshot']['cron'] == '* * * * *'
        assert accepted['scheduleSnapshot']['revision'] == 1
        with pytest.raises(Exception, match='Schedule changed'):
            save_schedule(
                db,
                (identifier, 'refresh'),
                ScheduleInput(cron='* * * * *', timezone='UTC', revision=1),
                clock,
            )
    recover(clock + timedelta(days=2))
    with session() as db:
        assert (
            require(db, schedule['id']).data['nextDue']
            == (clock + timedelta(days=2, minutes=5)).isoformat()
        )
        assert len(records(db, 'execution-cycle', identifier)) == 1


def test_inference_without_target_empty_and_collisions(monkeypatch):
    _, _, _, deployment, _ = setup_deploy()
    drain(monkeypatch)
    import joblib
    from studio.db import DATA_DIR
    from studio.deployment_execution import predict_batch

    with session() as db:
        current = require(db, deployment['id']).data
        model = require(db, current['activeModelId']).data
    artifact = joblib.load(DATA_DIR / model['path'])
    frame = pl.DataFrame({'x': [3, 1, 2]})
    output = predict_batch(artifact, frame)
    assert output['x'].to_list() == [3, 1, 2]
    assert predict_batch(artifact, frame.head(0)).columns == ['x', 'prediction']
    with pytest.raises(ValueError, match='reserved'):
        predict_batch(artifact, frame.with_columns(pl.lit(1).alias('prediction')))
    with pytest.raises(ValueError, match='Missing'):
        predict_batch(artifact, pl.DataFrame({'other': [1]}))


def test_leases_and_recursive_retention(monkeypatch):
    _, dataset, _, deployment, _ = setup_deploy()
    drain(monkeypatch)
    with session() as db:
        update(require(db, dataset['projectDatasetId']), versioningEnabled=False)
        protection = lease(db, [dataset['id']])
    cleanup_versions()
    with session() as db:
        assert require(db, dataset['id'])
        from studio.retention import protections

        assert any('Laboratory' in value for value in protections(db)[dataset['id']])
        with pytest.raises(Exception, match='expired'):
            lease(
                db,
                [dataset['id']],
                protection['id'],
                datetime.now(UTC) + timedelta(hours=1),
            )


def test_retraining_failure_preserves_model_and_manual_inference_uses_pin(monkeypatch):
    _, dataset, _, deployment, _ = setup_deploy()
    drain(monkeypatch)
    with session() as db:
        model_id = require(db, deployment['id']).data['activeModelId']
        source = require(db, dataset['projectDatasetId']).data['source']
    from studio.source_directories import source_root

    (source_root() / source['path']).write_text('x;z;y\n')
    response = client.post(
        f'/api/v1/resources/{deployment["id"]}/executions/training',
        json={'requestId': 'failed-training'},
    )
    assert response.status_code == 202
    inference = client.post(
        f'/api/v1/resources/{deployment["id"]}/executions/inference',
        json={'requestId': 'pinned-inference'},
    )
    assert inference.status_code == 202
    assert (
        inference.json()['graph']['nodes'][inference.json()['graph']['root']]['modelId']
        == model_id
    )
    drain(monkeypatch)
    with session() as db:
        assert require(db, deployment['id']).data['activeModelId'] == model_id
        assert require(db, response.json()['id']).data['status'] == 'failed'
        assert require(db, inference.json()['id']).data['status'] == 'completed'


def test_precedence_pause_archive_and_dependency_blocking(monkeypatch):
    _, _, etl, deployment, _ = setup_deploy()
    drain(monkeypatch)
    with session() as db:
        save_schedule(
            db,
            (etl['id'], 'refresh'),
            ScheduleInput(cron='0 6 * * *', timezone='UTC', revision=0, paused=False),
        )
        assert not get_schedule(db, etl['id'])['effective']
        schedule = get_schedule(db, deployment['id'], 'inference')
        save_schedule(
            db,
            (deployment['id'], 'inference'),
            ScheduleInput(
                cron=schedule['cron'],
                timezone='UTC',
                revision=schedule['revision'],
                paused=True,
            ),
        )
        assert not get_schedule(db, etl['id'])['effective']
    output_id = deployment['outputDatasetId']
    rejected = client.post(
        f'/api/v1/resources/{output_id}/executions/refresh',
        json={'requestId': 'paused-producer'},
    )
    assert rejected.status_code == 422 and 'paused' in rejected.text
    manual = client.post(
        f'/api/v1/resources/{deployment["id"]}/executions/inference',
        json={'requestId': 'manual-while-paused'},
    )
    assert manual.status_code == 202
    drain(monkeypatch)
    impact = client.get(f'/api/v1/deployments/{deployment["id"]}/removal-impact').json()
    assert (
        client.post(
            f'/api/v1/deployments/{deployment["id"]}/removal',
            json={'action': 'archive', 'impactToken': impact['impactToken']},
        ).status_code
        == 202
    )
    with session() as db:
        from studio.deployments import finish_removals

        finish_removals(db)
        assert require(db, deployment['id']).data['status'] == 'archived'
        assert get_schedule(db, etl['id'])['effective']
        assert records(db, 'model-version', deployment['id'])


def test_cleanup_retries_files_after_committed_tombstone(monkeypatch):
    from etl_workspace_test import finish, setup
    from studio.dataset_paths import dataset_path

    _, source, _, _ = setup()
    with session() as db:
        old = require(db, source['id']).data['currentVersionId']
        path = dataset_path(require(db, old).data)
    response = client.post(f'/api/v1/project-datasets/{source["id"]}/refreshes')
    finish(response.json())
    with session() as db:
        update(require(db, source['id']), versioningEnabled=False)
        protection = lease(db, [old])
    cleanup_versions()
    assert path.is_file()
    with session() as db:
        db.delete(require(db, protection['id']))
    with monkeypatch.context() as patch:
        patch.setattr(
            type(path),
            'unlink',
            lambda *args, **kwargs: (_ for _ in ()).throw(
                OSError('Simulated disk failure')
            ),
        )
        with pytest.raises(OSError, match='Simulated'):
            cleanup_versions()
    with session() as db:
        assert db.get(Record, old) is None
        assert records(db, 'snapshot-cleanup')
    cleanup_versions()
    assert not path.exists()


def test_removal_during_initial_cycle_does_not_reactivate_deployment(monkeypatch):
    _, _, _, deployment, _ = setup_deploy()
    with session() as db:
        advance(db)
    impact = client.get(f'/api/v1/deployments/{deployment["id"]}/removal-impact').json()
    response = client.post(
        f'/api/v1/deployments/{deployment["id"]}/removal',
        json={'action': 'archive', 'impactToken': impact['impactToken']},
    )
    assert response.status_code == 202
    drain(monkeypatch)
    with session() as db:
        from studio.deployments import finish_removals

        finish_removals(db)
        assert require(db, deployment['id']).data['status'] == 'archived'
        assert not records(db, 'deployment-inference', deployment['id'])


def test_deleted_producer_preserves_jobs_referenced_by_surviving_cycles(monkeypatch):
    from studio.db import insert
    from studio.deployment_cleanup import retire_unreferenced

    project, _, etl, deployment, _ = setup_deploy()
    drain(monkeypatch)
    with session() as db:
        inference = records(db, 'deployment-inference', deployment['id'])[0]
        consumer = insert(
            db,
            'execution-cycle',
            {
                'purpose': 'refresh',
                'status': 'completed',
                'graph': {
                    'nodes': {'producer': {'modelId': inference.data['modelId']}}
                },
                'nodes': {'producer': {'jobId': inference.id}},
            },
            etl['id'],
        )
        db.flush()
        retire_unreferenced(db, require(db, deployment['id']))
        db.flush()
        assert db.get(Record, inference.id) is not None
        assert db.get(Record, consumer['id']) is not None

        from studio.deletion import delete_record

        delete_record(db, project['id'])
        db.flush()
        assert records(db, 'model-cleanup')
        assert not records(db, 'model-version')


def test_additive_migration_preserves_existing_history_without_schedules(monkeypatch):
    from importlib import import_module

    from studio.db import insert

    migration = import_module('migrations.versions.003_automation')
    with session() as db:
        dataset = insert(db, 'project-dataset', {'name': 'Existing source'})
        version = insert(db, 'dataset', {'path': 'retained.parquet'}, dataset['id'])
        db.flush()
        monkeypatch.setattr(migration.op, 'get_bind', db.connection)
        migration.upgrade()
        db.expire_all()
        assert require(db, dataset['id']).data['versioningEnabled'] is True
        assert require(db, version['id']).data['legacyRetention'] is True
        assert require(db, version['id']).data['path'] == 'retained.parquet'
        assert records(db, 'schedule') == []


def test_model_cleanup_retries_after_filesystem_failure(monkeypatch):
    import shutil

    from studio.db import DATA_DIR, insert
    from studio.deployment_cleanup import cleanup_models

    directory = DATA_DIR / 'deployments' / 'cleanup-retry'
    directory.mkdir(parents=True, exist_ok=True)
    artifact = directory / 'pipeline.joblib'
    artifact.write_bytes(b'model')
    with session() as db:
        pending = insert(
            db, 'model-cleanup', {'path': str(artifact.relative_to(DATA_DIR))}
        )
    remove = shutil.rmtree

    def unavailable(path, ignore_errors=False):
        if not ignore_errors:
            raise PermissionError('Temporary filesystem failure')

    monkeypatch.setattr(shutil, 'rmtree', unavailable)
    with pytest.raises(PermissionError):
        cleanup_models()
    with session() as db:
        assert db.get(Record, pending['id']) is not None
    assert artifact.is_file()
    monkeypatch.setattr(shutil, 'rmtree', remove)
    cleanup_models()
    assert not directory.exists()
    with session() as db:
        assert db.get(Record, pending['id']) is None
