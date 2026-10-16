"""Selection publishes independent experiments and preserves completed work."""

import polars as pl
import pytest
from studio.db import Record, session, update
from studio.estimator import PipelineEstimator
from studio.native_lab import WorkspaceLab
from studio.worker import recover
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def selection_case():
    _, _, lab, config = setup_lab()
    config.update(
        features=['x', 'z', 'x_sq'],
        targetTransform='Log1pTarget',
        steps=[
            {
                'id': 'square',
                'transformer': 'PowerFeatures',
                'parameters': {'features': ['x'], 'suffix': '_sq'},
            }
        ],
    )
    source = result(enqueue(lab, config))
    assert source['status'] == 'completed', source['error']
    return lab, source


def eliminate_first(self, pipeline, features, **kwargs):
    return pl.DataFrame(
        {
            **{
                f: [0.0 if len(features) > 1 and f == features[0] else 1.0]
                for f in features
            },
            'fold_number': [1],
        }
    )


def test_successive_reductions_train_only_new_sets_and_publish(monkeypatch):
    from target_holdout_test import upload_test

    lab, source = selection_case()
    test = upload_test()
    client.put(
        f'/api/v1/laboratories/{lab["id"]}/test-dataset', json={'datasetId': test['id']}
    )
    monkeypatch.setattr(WorkspaceLab, 'permutation_feature_importance', eliminate_first)
    trained = []
    fit = PipelineEstimator.fit

    def capture(self, df):
        trained.append(list(self.config['features']))
        return fit(self, df)

    monkeypatch.setattr(PipelineEstimator, 'fit', capture)
    job = result(
        enqueue(lab, {'experimentId': source['id'], 'nIters': 1}, 'feature-selections')
    )
    assert job['status'] == 'completed', job['error']
    assert (
        trained == [['z', 'x_sq']] * 3 + [['x_sq']] * 3
    )  # Two CV folds and external refit.
    assert job['result']['retained'] == ['x_sq']
    assert job['result']['conclusion'] == 'no-removal'
    saved = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    assert len(saved['results']['rows']) == 3
    children = [e for e in saved['experiments'] if e.get('selection')]
    assert len(children) == 2
    for step, child in enumerate(children, 1):
        assert child['selection']['step'] == step
        assert child['testDatasetId'] == test['id']
        assert child['result']['testEvaluation']['datasetId'] == test['id']
        for key in [
            'steps',
            'targetTransform',
            'hyperparameters',
            'earlyStopping',
            'classificationThreshold',
        ]:
            assert child['configuration'][key] == source['configuration'][key]
        assert (
            client.get(
                f'/api/v1/laboratories/{lab["id"]}/feature-importances',
                params={'experimentId': child['id']},
            ).json()[0]['status']
            == 'completed'
        )
    assert job['result']['finalExperimentId'] == children[-1]['id']
    assert client.delete(f'/api/v1/records/{source["id"]}').status_code == 204
    assert client.get(f'/api/v1/jobs/{children[-1]["id"]}').status_code == 200


@pytest.mark.parametrize(
    'value, conclusion',
    [
        (1.0, 'no-removal'),
        (0.0, 'all-removed'),
        (float('nan'), 'no-removal'),
        (None, 'no-removal'),
    ],
)
def test_terminal_selection_does_not_train(monkeypatch, value, conclusion):
    lab, source = selection_case()
    monkeypatch.setattr(
        WorkspaceLab,
        'permutation_feature_importance',
        lambda self, pipeline, features, **kwargs: pl.DataFrame(
            {
                **{f: [value] for f in features},
                'fold_number': [1],
            }
        ),
    )

    def forbidden(*args, **kwargs):
        raise AssertionError('No reduced experiment should be trained')

    monkeypatch.setattr(PipelineEstimator, 'fit', forbidden)
    job = result(enqueue(lab, {'experimentId': source['id']}, 'feature-selections'))
    assert job['status'] == 'completed', job['error']
    assert job['result']['conclusion'] == conclusion
    assert job['result']['finalExperimentId'] == (
        source['id'] if conclusion == 'no-removal' else None
    )
    assert (
        len(client.get(f'/api/v1/laboratories/{lab["id"]}').json()['experiments']) == 1
    )


def test_failed_later_step_preserves_checkpoint_progress_and_deletion_guards(
    monkeypatch,
):
    lab, source = selection_case()
    calls = []

    def importance(self, pipeline, features, **kwargs):
        current = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
        for experiment in current['experiments']:
            assert (
                client.delete(f'/api/v1/records/{experiment["id"]}').status_code == 409
            )
        calls.append(list(features))
        if len(calls) == 2:
            raise ValueError('Second analysis unavailable')
        return eliminate_first(self, pipeline, features)

    monkeypatch.setattr(WorkspaceLab, 'permutation_feature_importance', importance)
    job = result(enqueue(lab, {'experimentId': source['id']}, 'feature-selections'))
    assert job['status'] == 'failed' and job['result'] is None
    assert len(job['progress']['steps']) == 1
    saved = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    assert len(saved['results']['rows']) == 2
    child = next(e for e in saved['experiments'] if e.get('selection'))
    assert child['status'] == 'completed'
    analyses = client.get(
        f'/api/v1/laboratories/{lab["id"]}/feature-importances',
        params={'experimentId': child['id']},
    ).json()
    assert analyses[0]['status'] == 'failed'
    # Simulate a restart while this same persisted step was active.
    with session() as db:
        update(db.get(Record, job['id']), status='running')
        update(db.get(Record, analyses[0]['id']), status='running')
    recover()
    interrupted = client.get(f'/api/v1/jobs/{job["id"]}').json()
    assert interrupted['status'] == 'interrupted'
    assert interrupted['progress'] == job['progress']
    assert client.get(f'/api/v1/jobs/{child["id"]}').json()['status'] == 'completed'
    assert (
        client.get(f'/api/v1/jobs/{analyses[0]["id"]}').json()['status']
        == 'interrupted'
    )


def test_reduced_training_failure_preserves_completed_experiments(monkeypatch):
    lab, source = selection_case()
    monkeypatch.setattr(WorkspaceLab, 'permutation_feature_importance', eliminate_first)
    fit = PipelineEstimator.fit

    def fail_final(self, df):
        if len(self.config['features']) == 1:
            raise ValueError('Reduced training failed')
        return fit(self, df)

    monkeypatch.setattr(PipelineEstimator, 'fit', fail_final)
    job = result(enqueue(lab, {'experimentId': source['id']}, 'feature-selections'))
    assert job['status'] == 'failed'
    assert len(job['progress']['steps']) == 2
    saved = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    assert len(saved['results']['rows']) == 2
    children = [e for e in saved['experiments'] if e.get('selection')]
    assert [e['status'] for e in children] == ['completed', 'failed']
    assert children[-1]['result'] is None
    assert saved['checkpoint']


def test_unmarked_selection_keeps_historical_result_and_no_generated_experiments():
    _, _, lab, config = setup_lab()
    source = result(enqueue(lab, config))
    job = enqueue(
        lab, {'experimentId': source['id'], 'nIters': 1}, 'feature-selections'
    )
    with session() as db:
        record = db.get(Record, job['id'])
        record.data = {
            key: value for key, value in record.data.items() if key != 'analysisMode'
        }
    completed = result(job)
    assert completed['status'] == 'completed', completed['error']
    assert 'draft' in completed['result']
    assert (
        len(client.get(f'/api/v1/laboratories/{lab["id"]}').json()['experiments']) == 1
    )
