"""Producer deletion retains outputs and releases scheduling atomically."""

from etl_workspace_test import client, created, finish, setup, submit
from etl_workspace_test import workspace as workspace
from studio.db import session, update
from studio.records import require


def test_empty_output_survives_and_rejects_generation_and_schedule():
    project = created('/projects', {'name': 'Retained output'})
    etl = created(f'/projects/{project["id"]}/etls', {'name': 'Empty ETL'})
    identifier = etl['outputDatasetId']
    assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 204
    retained = client.get(f'/api/v1/project-datasets/{identifier}').json()
    assert retained['origin'] == 'independent'
    assert retained['source'] == {}
    assert retained['currentVersionId'] is None
    assert client.post(f'/api/v1/project-datasets/{identifier}/runs').status_code == 422
    response = client.put(
        f'/api/v1/project-datasets/{identifier}',
        json={
            'name': retained['name'],
            'revision': retained['revision'],
            'cron': '* * * * *',
        },
    )
    assert response.status_code == 422
    assert 'independent' in response.text.lower()


def test_active_run_blocks_deletion_and_retains_schedule():
    _, _, _, etl = setup()
    identifier = etl['outputDatasetId']
    with session() as db:
        update(require(db, identifier), nextRunAt='2027-01-01T00:00:00Z')
    job = submit(etl)
    assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 409
    with session() as db:
        assert require(db, identifier).data['source']['etlId'] == etl['id']
        assert require(db, identifier).data['nextRunAt']
    finish(job)
    assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 204
    with session() as db:
        assert require(db, identifier).data['nextRunAt'] is None


def test_pipeline_schedule_and_archives_survive_producer_deletion(monkeypatch):
    from studio.dataset_paths import dataset_path
    from studio.dataset_settings import DatasetSelection
    from studio.pipelines.scheduling import start_scheduled
    from studio.pipelines.storage import submit as train
    from studio.project_datasets import snapshot
    from studio.worker import process_one

    project, _, _, etl = setup()
    version = finish(submit(etl))['result']
    dataset_id = etl['outputDatasetId']
    pipeline = client.post(
        f'/api/v1/projects/{project["id"]}/pipelines',
        json={
            'name': 'Scheduled model',
            'projectDatasetId': dataset_id,
            'problem': 'regression',
            'targetVariable': 'y',
            'configuration': {'modelAlgorithm': 'LinearRegression', 'features': ['x']},
            'cron': '* * * * *',
        },
    ).json()
    with session() as db:
        run = start_scheduled(db, require(db, pipeline['id']))
        producer = require(db, run['producerJobId'])
        # Even a completed producer remains operationally required while training waits.
        update(producer, status='completed')
    assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 409
    with session() as db:
        assert require(db, dataset_id).data['scheduleOwnerId'] == pipeline['id']
        update(require(db, run['id']), status='failed')

    # A late protection failure must roll back schedule release and output detachment.
    def fail(*_):
        from fastapi import HTTPException

        raise HTTPException(409, 'Concurrent dependency')

    with monkeypatch.context() as patch:
        patch.setattr('studio.deletion.protect_active_selection', fail)
        assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 409
    with session() as db:
        assert require(db, dataset_id).data['origin'] == 'etl'
        assert require(db, pipeline['id']).data['cron']
    assert client.delete(f'/api/v1/records/{etl["id"]}').status_code == 204
    with session() as db:
        dataset = require(db, dataset_id)
        assert dataset.data['source'] == {}
        assert dataset.data['scheduleOwnerId'] is None
        assert (
            dataset.data['archivedGenerations'][0]['partitions'][0]['versionId']
            == version['id']
        )
        retained = snapshot(
            db,
            project['id'],
            DatasetSelection(projectDatasetId=dataset_id, readMode='all'),
        )
        assert dataset_path(retained).is_file()
        model = require(db, pipeline['id'])
        assert model.data['cron'] is None and model.data['nextRunAt'] is None
        train(db, model)
    assert process_one()
    assert (
        client.get(f'/api/v1/pipelines/{pipeline["id"]}').json()['operation']['status']
        == 'completed'
    )
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 204
