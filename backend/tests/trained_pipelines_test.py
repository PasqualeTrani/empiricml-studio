"""Persistent training definitions, exact snapshots and schedule ownership."""

import joblib
import numpy as np
import polars as pl
from dataset_partitions_test import generation, output
from etl_workspace_test import client
from etl_workspace_test import workspace as workspace
from studio.dataset_paths import dataset_path
from studio.db import session, update
from studio.records import require
from studio.worker import process_one


def definition(dataset):
    return {
        'name': 'Production pipeline',
        'projectDatasetId': dataset,
        'targetVariable': 'value',
        'problem': 'regression',
        'configuration': {
            'modelAlgorithm': 'LinearRegression',
            'features': ['feature'],
        },
    }


def training_data():
    from datascript_fixture_test import ready_environment

    project, dataset = output('version')
    ready_environment(project)
    version = generation(dataset, [2, 4, 6, 8])
    frame = pl.DataFrame({'value': [2, 4, 6, 8], 'feature': [1, 2, 3, 4]})
    frame.write_parquet(dataset_path(version))
    with session() as db:
        update(
            require(db, version['id']),
            columns=[{'name': n, 'type': str(t)} for n, t in frame.schema.items()],
        )
    return project, dataset, version


def test_create_train_restore_and_revision_conflict():
    project, dataset, version = training_data()
    response = client.post(
        f'/api/v1/projects/{project}/pipelines',
        json={**definition(dataset), 'launch': True},
    )
    assert response.status_code == 201, response.text
    pipeline = response.json()
    assert (
        client.put(
            f'/api/v1/pipelines/{pipeline["id"]}',
            json={**definition(dataset), 'revision': 1},
        ).status_code
        == 409
    )
    assert process_one()
    runs = client.get(f'/api/v1/pipelines/{pipeline["id"]}/runs').json()
    assert runs[0]['status'] == 'completed', runs
    assert runs[0]['snapshotId'] == version['id']
    from studio.db import DATA_DIR

    artifact = joblib.load(DATA_DIR / runs[0]['result']['artifact'])
    predictions = artifact['estimator'].predict(
        pl.read_parquet(dataset_path(version))
        .with_row_index('__studio_row_id__')
        .lazy()
    )
    np.testing.assert_allclose(predictions, [2, 4, 6, 8])
    assert (
        client.put(
            f'/api/v1/pipelines/{pipeline["id"]}',
            json={**definition(dataset), 'revision': 0},
        ).status_code
        == 409
    )


def test_schedule_exclusive_and_release_keeps_previous_partitions():
    project, dataset, version = training_data()
    body = {**definition(dataset), 'cron': '0 0 * * *'}
    response = client.post(f'/api/v1/projects/{project}/pipelines', json=body)
    assert response.status_code == 201, response.text
    pipeline = response.json()
    assert (
        client.post(f'/api/v1/projects/{project}/pipelines', json=body).status_code
        == 409
    )
    with session() as db:
        data = require(db, dataset).data
        assert data['scheduleOwnerId'] == pipeline['id']
        assert data['nextRunAt'] is None
        assert (
            data['archivedGenerations'][0]['partitions'][0]['versionId']
            == version['id']
        )
        assert data['currentVersionId'] == version['id']
    assert client.delete(f'/api/v1/pipelines/{pipeline["id"]}').status_code == 204
    with session() as db:
        data = require(db, dataset).data
        assert data['scheduleOwnerId'] is None
        assert data['datasetSettings']['cron'] is None
        assert data['currentVersionId'] == version['id']


def test_logical_dataset_names_are_not_filenames():
    _, dataset, version = training_data()
    with session() as db:
        update(require(db, dataset), name='My Dataset.parquet exactly')
    result = next(
        d for d in client.get('/api/v1/datasets').json() if d['id'] == version['id']
    )
    assert result['name'] == 'My Dataset.parquet exactly'


def test_waiting_training_uses_exact_producer_output_not_latest():
    from datetime import datetime, timezone

    from studio.pipelines.scheduling import settle_dependencies
    from studio.records import records
    from studio.scheduler import tick

    project, dataset, _ = training_data()
    response = client.post(
        f'/api/v1/projects/{project}/pipelines',
        json={**definition(dataset), 'cron': '* * * * *'},
    )
    pipeline = response.json()
    with session() as db:
        update(require(db, pipeline['id']), nextRunAt='2027-01-01T00:00:00+00:00')
    tick(datetime(2027, 1, 1, tzinfo=timezone.utc))
    with session() as db:
        run = records(db, 'pipeline-run', pipeline['id'])[0]
        assert run.data['status'] == 'waiting'
        producer = require(db, run.data['producerJobId'])
        assert producer.data['status'] == 'queued'
        expected = producer.data['output']['versionId']
        # Simulate exact publication, then publish another version before dependency resolution.
        from studio.db import Record, insert_record

        original = require(db, require(db, dataset).data['currentVersionId']).data
        insert_record(
            db,
            Record(
                id=expected,
                kind='dataset',
                parent_id=dataset,
                data={**original, 'id': expected},
            ),
        )
        update(producer, status='completed')
        update(require(db, dataset), currentVersionId='another-publication')
        settle_dependencies(db)
        assert run.data['status'] == 'queued'
        assert run.data['snapshotId'] == expected
        update(require(db, pipeline['id']), nextRunAt='2027-01-01T00:01:00+00:00')
    tick(datetime(2027, 1, 1, 0, 1, tzinfo=timezone.utc))
    with session() as db:
        assert len(records(db, 'pipeline-run', pipeline['id'])) == 1
        assert (
            records(db, 'schedule-event', pipeline['id'])[-1].data['status']
            == 'skipped'
        )


def test_failed_retraining_keeps_last_artifact_and_protects_inputs():
    project, dataset, _ = training_data()
    pipeline = client.post(
        f'/api/v1/projects/{project}/pipelines',
        json={**definition(dataset), 'launch': True},
    ).json()
    assert process_one()
    saved = client.get(f'/api/v1/pipelines/{pipeline["id"]}').json()
    latest = saved['latestSuccessfulRunId']
    assert latest
    assert client.delete(f'/api/v1/records/{latest}').status_code == 409
    generation(
        dataset, [1, 2]
    )  # The next immutable version no longer contains the model feature.
    response = client.post(f'/api/v1/pipelines/{pipeline["id"]}/runs')
    assert response.status_code == 202
    assert process_one()
    saved = client.get(f'/api/v1/pipelines/{pipeline["id"]}').json()
    assert saved['operation']['status'] == 'failed'
    assert saved['latestSuccessfulRunId'] == latest
    assert client.delete(f'/api/v1/records/{dataset}').status_code == 409


def test_archived_partitions_all_preview_copy_and_ownership_release():
    from studio.dataset_settings import DatasetSelection
    from studio.project_datasets import snapshot

    project, dataset, first = training_data()
    pipeline = client.post(
        f'/api/v1/projects/{project}/pipelines',
        json={**definition(dataset), 'cron': '* * * * *'},
    ).json()
    with session() as db:
        result = snapshot(db, project, DatasetSelection(projectDatasetId=dataset))
        assert result['id'] == first['id']
    tree = client.get(f'/api/v1/project-datasets/{dataset}/tree').json()
    assert tree[0]['logicalPath'].startswith('previous/')
    assert (
        client.get(
            f'/api/v1/project-datasets/{dataset}/preview',
            params={'versionId': first['id']},
        ).status_code
        == 200
    )
    copy = client.post(f'/api/v1/project-datasets/{dataset}/copies')
    assert copy.status_code == 201, copy.text
    assert not copy.json().get('scheduleOwnerId')
    assert copy.json()['currentVersionId'] != first['id']
    assert client.delete(f'/api/v1/pipelines/{pipeline["id"]}').status_code == 204
    with session() as db:
        all_data = snapshot(
            db, project, DatasetSelection(projectDatasetId=dataset, readMode='all')
        )
        assert pl.read_parquet(dataset_path(all_data)).height == 4


def test_cross_project_definition_and_invalid_feature_rejected():
    project, dataset, _ = training_data()
    other, _ = output()
    assert (
        client.post(
            f'/api/v1/projects/{other}/pipelines', json=definition(dataset)
        ).status_code
        == 422
    )
    body = definition(dataset)
    body['configuration']['features'] = ['missing']
    assert (
        client.post(f'/api/v1/projects/{project}/pipelines', json=body).status_code
        == 422
    )


def test_binary_and_transformed_target_artifacts():
    from studio.db import DATA_DIR

    project, dataset, version = training_data()
    body = definition(dataset)
    body['configuration']['targetTransform'] = 'Log1pTarget'
    pipeline = client.post(
        f'/api/v1/projects/{project}/pipelines', json={**body, 'launch': True}
    ).json()
    assert process_one()
    run = client.get(f'/api/v1/pipelines/{pipeline["id"]}/runs').json()[0]
    assert run['status'] == 'completed', run
    artifact = joblib.load(DATA_DIR / run['result']['artifact'])
    assert artifact['estimator'].predict(
        pl.read_parquet(dataset_path(version))
        .with_row_index('__studio_row_id__')
        .lazy()
    ).shape == (4,)
    frame = pl.DataFrame({'value': ['no', 'yes', 'no', 'yes'], 'feature': [1, 2, 1, 2]})
    frame.write_parquet(dataset_path(version))
    body = definition(dataset)
    body['problem'] = 'binary'
    body['configuration']['modelAlgorithm'] = 'LogisticRegression'
    response = client.post(
        f'/api/v1/projects/{project}/pipelines', json={**body, 'launch': True}
    )
    assert response.status_code == 201, response.text
    assert process_one()
    run = client.get(f'/api/v1/pipelines/{response.json()["id"]}/runs').json()[0]
    assert run['status'] == 'completed', run
    artifact = joblib.load(DATA_DIR / run['result']['artifact'])
    assert artifact['classes'] == ['no', 'yes']
    probabilities = artifact['estimator'].predict(
        frame.with_row_index('__studio_row_id__').lazy()
    )
    assert probabilities[0] < probabilities[1]


def test_reuses_active_producer_and_propagates_interruption_without_fallback():
    from datetime import datetime, timezone

    from studio.dataset_api import submit_producer
    from studio.pipelines.scheduling import settle_dependencies
    from studio.records import records
    from studio.scheduler import tick

    project, dataset, _ = training_data()
    pipeline = client.post(
        f'/api/v1/projects/{project}/pipelines',
        json={**definition(dataset), 'cron': '* * * * *'},
    ).json()
    with session() as db:
        producer = submit_producer(db, require(db, dataset))
        update(require(db, pipeline['id']), nextRunAt='2027-01-01T00:00:00+00:00')
    tick(datetime(2027, 1, 1, tzinfo=timezone.utc))
    with session() as db:
        run = records(db, 'pipeline-run', pipeline['id'])[0]
        assert run.data['producerJobId'] == producer['id']
        update(require(db, producer['id']), status='interrupted', error='Restarted')
        settle_dependencies(db)
        assert run.data['status'] == 'interrupted'
        assert run.data['snapshotId'] is None
        assert run.data['result'] is None


def test_revision_updates_rollback_conflicts_and_project_delete_cascades():
    project, dataset, _ = training_data()
    body = definition(dataset)
    pipeline = client.post(f'/api/v1/projects/{project}/pipelines', json=body).json()
    saved = client.put(
        f'/api/v1/pipelines/{pipeline["id"]}',
        json={**body, 'revision': 1, 'description': 'Updated'},
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()['revision'] == 2
    assert (
        client.put(
            f'/api/v1/pipelines/{pipeline["id"]}',
            json={**body, 'revision': 1, 'cron': '* * * * *'},
        ).status_code
        == 409
    )
    with session() as db:
        assert not require(db, dataset).data.get('scheduleOwnerId')
    assert client.delete(f'/api/v1/records/{project}').status_code == 204
    assert client.get(f'/api/v1/pipelines/{pipeline["id"]}').status_code == 404


def test_generated_features_preview_and_concurrent_manual_submission():
    from concurrent.futures import ThreadPoolExecutor

    project, dataset, _ = training_data()
    body = definition(dataset)
    body['configuration'].update(
        steps=[
            {
                'id': 'square',
                'transformer': 'PowerFeatures',
                'parameters': {'features': ['feature'], 'suffix': '_sq'},
            }
        ],
        features=['feature_sq'],
    )
    preview = client.post(f'/api/v1/projects/{project}/pipeline-previews', json=body)
    assert preview.status_code == 202, preview.text
    assert process_one()
    result = client.get(f'/api/v1/jobs/{preview.json()["id"]}').json()
    assert result['status'] == 'completed', result
    assert 'feature_sq' in [c['name'] for c in result['result']['columns']]
    pipeline = client.post(f'/api/v1/projects/{project}/pipelines', json=body).json()
    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(
            pool.map(
                lambda _: (
                    client.post(f'/api/v1/pipelines/{pipeline["id"]}/runs').status_code
                ),
                range(2),
            )
        )
    assert sorted(statuses) == [202, 409]
    assert process_one()
    saved = client.get(f'/api/v1/pipelines/{pipeline["id"]}').json()
    assert saved['operation']['status'] == 'completed', saved


def test_partition_transition_rejects_active_producer_atomically():
    from studio.dataset_api import submit_producer
    from studio.records import records

    project, dataset, _ = training_data()
    with session() as db:
        submit_producer(db, require(db, dataset))
    result = client.post(
        f'/api/v1/projects/{project}/pipelines',
        json={**definition(dataset), 'cron': '* * * * *'},
    )
    assert result.status_code == 409
    with session() as db:
        assert not records(db, 'trained-pipeline', project)
        assert (
            require(db, dataset).data['datasetSettings']['partitionMode'] == 'version'
        )
        assert not require(db, dataset).data.get('archivedGenerations')


def test_temporal_transition_preserves_legacy_snapshot_without_manifest():
    from studio.dataset_settings import DatasetSelection
    from studio.project_datasets import snapshot

    project, dataset, first = training_data()
    with session() as db:
        update(require(db, dataset), partitions=[])
    response = client.post(
        f'/api/v1/projects/{project}/pipelines',
        json={**definition(dataset), 'cron': '* * * * *'},
    )
    assert response.status_code == 201, response.text
    tree = client.get(f'/api/v1/project-datasets/{dataset}/tree').json()
    assert [entry['versionId'] for entry in tree] == [first['id']]
    assert tree[0]['logicalPath'].startswith('previous/')
    with session() as db:
        assert (
            snapshot(db, project, DatasetSelection(projectDatasetId=dataset))['id']
            == first['id']
        )
    second = generation(dataset, [10, 12])
    frame = pl.DataFrame({'value': [10, 12], 'feature': [5, 6]})
    frame.write_parquet(dataset_path(second))
    with session() as db:
        update(
            require(db, second['id']),
            columns=[{'name': n, 'type': str(t)} for n, t in frame.schema.items()],
        )
        assert (
            snapshot(db, project, DatasetSelection(projectDatasetId=dataset))['id']
            == second['id']
        )
        combined = snapshot(
            db, project, DatasetSelection(projectDatasetId=dataset, readMode='all')
        )
    assert pl.read_parquet(dataset_path(combined))['value'].to_list() == [
        2,
        4,
        6,
        8,
        10,
        12,
    ]
    assert dataset_path(first).is_file()
