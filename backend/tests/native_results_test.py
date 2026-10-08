"""API tables preserve native values, schema and checkpoint boundaries."""

import pytest
from fastapi.testclient import TestClient
from studio.api import app
from workspace_test import empty_workspace, enqueue, result, setup_lab  # noqa: F401

client = TestClient(app)


def test_empty_laboratory_exposes_native_schema():
    _, _, lab, _ = setup_lab()
    table = client.get(f'/api/v1/laboratories/{lab["id"]}').json()['results']
    assert table['rows'] == []
    assert [c['name'] for c in table['columns']][:4] == [
        'experiment_id',
        'name',
        'description',
        'cv_mean_score_1',
    ]


@pytest.mark.parametrize('metrics', [['RMSE'], ['RMSE', 'MAE', 'MSE']])
def test_api_matches_native_checkpoint(metrics):
    from studio.db import Record, session
    from studio.native_lab import restore_lab
    from studio.serialization import dataframe_table

    _, _, lab, config = setup_lab()
    with session() as db:
        record = db.get(Record, lab['id'])
        record.data = {**record.data, 'metrics': metrics}
    a = result(enqueue(lab, config))
    b = result(enqueue(lab, config))
    assert a['status'] == b['status'] == 'completed'
    api_lab = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    native = restore_lab(api_lab)
    assert api_lab['results'] == dataframe_table(native.results)
    assert [a['nativeExperimentId'], b['nativeExperimentId']] == [1, 2]
    assert b['result']['details'] == dataframe_table(native._details_of(2))
    assert 'summary' not in b['result']
    assert api_lab['results']['rows'][0]['timestamp_utc'].endswith('+00:00')


def test_failed_run_does_not_publish_or_advance_checkpoint():
    _, _, lab, config = setup_lab()
    first = result(enqueue(lab, config))
    before = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    config['features'] = ['missing']
    failed = result(enqueue(lab, config))
    assert failed['status'] == 'failed'
    assert failed['result'] is None and failed['nativeExperimentId'] is None
    after = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    assert after['checkpoint'] == before['checkpoint']
    assert after['results'] == before['results']
    config['features'] = ['x']
    next_run = result(enqueue(lab, config))
    assert next_run['nativeExperimentId'] == first['nativeExperimentId'] + 1


def test_unpublished_checkpoint_is_ignored_after_restart(monkeypatch):
    from studio import experiments
    from studio.worker import recover

    _, _, lab, config = setup_lab()
    first = result(enqueue(lab, config))
    checkpoint = experiments.checkpoint_values

    def interrupt_after_save(native):
        checkpoint(native)
        raise SystemExit('Worker stopped before database commit')

    with monkeypatch.context() as patch:
        patch.setattr(experiments, 'checkpoint_values', interrupt_after_save)
        interrupted = enqueue(lab, config)
        with pytest.raises(SystemExit):
            result(interrupted)
    recover()
    assert (
        client.get(f'/api/v1/jobs/{interrupted["id"]}').json()['status']
        == 'interrupted'
    )
    completed = result(enqueue(lab, config))
    assert completed['nativeExperimentId'] == 2
    saved = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    assert [row['experiment_id'] for row in saved['results']['rows']] == [
        first['nativeExperimentId'],
        2,
    ]


def test_deletion_updates_native_checkpoint_without_reusing_identifiers():
    from studio.native_lab import restore_lab

    _, _, lab, config = setup_lab()
    first = result(enqueue(lab, config))
    second = result(enqueue(lab, config))
    assert client.delete(f'/api/v1/records/{first["id"]}').status_code == 204
    saved = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    native = restore_lab(saved)
    assert native.results['experiment_id'].to_list() == [second['nativeExperimentId']]
    assert native.results_details['experiment_id'].unique().to_list() == [2]
    assert result(enqueue(lab, config))['nativeExperimentId'] == 3


def test_serializes_nonfinite_values_and_utc():
    from datetime import datetime

    import polars as pl
    from studio.serialization import dataframe_table

    table = dataframe_table(
        pl.DataFrame(
            {
                'value': [float('nan'), float('inf')],
                'timestamp_utc': [datetime(2026, 1, 1)] * 2,
            }
        )
    )
    assert [row['value'] for row in table['rows']] == [None, None]
    assert table['rows'][0]['timestamp_utc'] == '2026-01-01T00:00:00+00:00'
