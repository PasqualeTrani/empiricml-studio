"""Persistent Best ownership, revisions, execution snapshots and partial results."""

import pytest
from studio.db import Record, session, update
from studio.worker import process_one
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def read_lab(lab):
    return client.get(f'/api/v1/laboratories/{lab["id"]}').json()


def designate(lab, experiment):
    return client.put(
        f'/api/v1/laboratories/{lab["id"]}/best-experiment',
        json={'experimentId': experiment['id']},
    )


def launch(lab, auto=False, stop=False, algorithm='LinearRegression'):
    return enqueue(
        lab,
        {
            'common': {'name': 'Candidate', 'features': ['x']},
            'algorithms': [
                {'id': 'model', 'kind': 'manual', 'modelAlgorithm': algorithm}
            ],
            'executionOptions': {'autoUpdateBest': auto, 'earlyStopping': stop},
        },
        'experiment-batches',
    )['experiments'][0]


def test_best_revision_idempotence_and_deletion():
    _, _, lab, config = setup_lab()
    assert read_lab(lab)['bestExperimentId'] is None
    a, b = result(enqueue(lab, config)), result(enqueue(lab, config))
    assert designate(lab, a).json() == {'bestExperimentId': a['id'], 'bestRevision': 1}
    assert designate(lab, a).json()['bestRevision'] == 1
    assert designate(lab, b).json()['bestRevision'] == 2
    assert client.delete(f'/api/v1/records/{b["id"]}').status_code == 204
    assert read_lab(lab)['bestExperimentId'] is None
    assert read_lab(lab)['bestRevision'] == 3


def test_best_rejects_incomplete_and_foreign_experiments():
    _, _, lab, config = setup_lab()
    queued = enqueue(lab, config)
    assert designate(lab, queued).status_code == 422
    completed = result(queued)
    _, _, other, _ = setup_lab()
    assert designate(other, completed).status_code == 422
    with session() as db:
        record = db.get(Record, completed['id'])
        update(record, result={**record.data['result'], 'details': {'rows': []}})
    assert designate(lab, completed).status_code == 422


def test_options_require_best_and_do_not_publish_jobs():
    _, _, lab, _ = setup_lab()
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/experiment-batches',
        json={
            'common': {'features': ['x']},
            'algorithms': [{'id': 'model', 'modelAlgorithm': 'LinearRegression'}],
            'executionOptions': {'earlyStopping': True},
        },
    )
    assert response.status_code == 422
    assert read_lab(lab)['experiments'] == []


@pytest.mark.parametrize(
    'auto,stop', [(False, False), (False, True), (True, False), (True, True)]
)
def test_independent_execution_options(auto, stop):
    _, _, lab, config = setup_lab()
    best = result(
        enqueue(
            lab, {**config, 'modelAlgorithm': 'LinearRegression', 'hyperparameters': {}}
        )
    )
    assert designate(lab, best).status_code == 200
    with session() as db:
        update(db.get(Record, lab['id']), allowedWorseFolds=0)
    # Recreate checkpoint criteria through its existing native state.
    from studio.native_lab import checkpoint_values, restore_lab

    with session() as db:
        record = db.get(Record, lab['id'])
        native = restore_lab(record.data)
        native.n_folds_threshold = 0
        update(record, **checkpoint_values(native))
    candidate = result(launch(lab, auto, stop, 'DecisionTree'))
    assert candidate['status'] == ('stopped' if stop else 'completed'), candidate
    assert candidate['configuration']['earlyStopping'] is False
    if auto or stop:
        assert candidate['executionReference']['experimentId'] == best['id']
    assert read_lab(lab)['bestExperimentId'] == best['id']
    if stop:
        assert (
            candidate['result']['execution']['evaluatedFolds'] < lab['partitionCount']
        )
        assert candidate['result']['testEvaluation'] is None
    assert result(launch(lab))['status'] == 'completed'


def test_queued_experiments_capture_current_best_at_start():
    _, _, lab, config = setup_lab()
    first, second = result(enqueue(lab, config)), result(enqueue(lab, config))
    designate(lab, first)
    a, b = launch(lab, auto=True), launch(lab, auto=True)
    process_one()
    designate(lab, second)
    process_one()
    assert (
        client.get(f'/api/v1/jobs/{a["id"]}').json()['executionReference'][
            'experimentId'
        ]
        == first['id']
    )
    assert (
        client.get(f'/api/v1/jobs/{b["id"]}').json()['executionReference'][
            'experimentId'
        ]
        == second['id']
    )


@pytest.mark.parametrize('manual_change', [False, True])
def test_automatic_promotion_respects_manual_revision(monkeypatch, manual_change):
    from studio import worker

    _, _, lab, config = setup_lab()
    best = result(
        enqueue(
            lab,
            {
                **config,
                'modelAlgorithm': 'DecisionTree',
                'hyperparameters': {'max_depth': 1},
            },
        )
    )
    other = result(enqueue(lab, config))
    designate(lab, best)
    original = worker.train_experiment

    def train_then_change(*args):
        evaluated = original(*args)
        assert evaluated[0]['bestComparison']['passed']
        if manual_change:
            designate(lab, other)
        return evaluated

    monkeypatch.setattr(worker, 'train_experiment', train_then_change)
    candidate = result(launch(lab, auto=True))
    assert candidate['status'] == 'completed'
    assert read_lab(lab)['bestExperimentId'] == (
        other['id'] if manual_change else candidate['id']
    )


def test_stopped_results_survive_recovery_and_cannot_enter_full_analyses():
    from studio.native_lab import checkpoint_values, restore_lab
    from studio.worker import recover

    _, _, lab, config = setup_lab()
    best = result(
        enqueue(
            lab, {**config, 'modelAlgorithm': 'LinearRegression', 'hyperparameters': {}}
        )
    )
    designate(lab, best)
    with session() as db:
        record = db.get(Record, lab['id'])
        native = restore_lab(record.data)
        native.n_folds_threshold = 0
        update(record, **checkpoint_values(native))
    stopped = result(launch(lab, auto=True, stop=True, algorithm='DecisionTree'))
    assert stopped['status'] == 'stopped'
    saved = read_lab(lab)
    native = restore_lab(saved)
    assert (
        native._details_of(stopped['nativeExperimentId']).height
        == stopped['result']['execution']['evaluatedFolds']
    )
    recover()
    assert read_lab(lab)['checkpoint'] == saved['checkpoint']
    assert designate(lab, stopped).status_code == 422
    for endpoint in ['feature-importances', 'feature-selections', 'test-evaluations']:
        assert (
            client.post(
                f'/api/v1/laboratories/{lab["id"]}/{endpoint}',
                json={'experimentId': stopped['id']},
            ).status_code
            == 422
        )
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/comparisons',
            json={'referenceId': best['id'], 'candidateId': stopped['id']},
        ).status_code
        == 422
    )


def test_failure_never_promotes_or_publishes_checkpoint(monkeypatch):
    from studio import experiment_evaluation

    _, _, lab, config = setup_lab()
    best = result(enqueue(lab, config))
    designate(lab, best)
    before = read_lab(lab)

    def fail_comparison(*args):
        raise ValueError('Comparison failed')

    monkeypatch.setattr(experiment_evaluation, 'compare', fail_comparison)
    failed = result(launch(lab, auto=True))
    assert failed['status'] == 'failed'
    after = read_lab(lab)
    assert after['checkpoint'] == before['checkpoint']
    assert after['bestExperimentId'] == best['id']
    assert failed['result'] is None


def test_external_failure_blocks_promotion_and_stopping_skips_external_test(
    monkeypatch,
):
    from automatic_test_scores_test import attach
    from studio import experiment_evaluation
    from studio.native_lab import checkpoint_values, restore_lab

    _, _, lab, config = setup_lab()
    best = result(
        enqueue(
            lab, {**config, 'modelAlgorithm': 'LinearRegression', 'hyperparameters': {}}
        )
    )
    designate(lab, best)
    attach(lab)
    before = read_lab(lab)

    def fail_test(*args):
        raise ValueError('External test failed')

    monkeypatch.setattr(experiment_evaluation, 'evaluate_test', fail_test)
    failed = result(launch(lab, auto=True))
    assert failed['status'] == 'failed'
    assert read_lab(lab)['checkpoint'] == before['checkpoint']
    assert read_lab(lab)['bestExperimentId'] == best['id']
    with session() as db:
        record = db.get(Record, lab['id'])
        native = restore_lab(record.data)
        native.n_folds_threshold = 0
        update(record, **checkpoint_values(native))
    stopped = result(launch(lab, auto=True, stop=True, algorithm='DecisionTree'))
    assert stopped['status'] == 'stopped'
    assert stopped['result']['testEvaluation'] is None


def test_options_reach_baselines_and_searches_without_entering_training_config():
    from batches_test import batch, manual

    _, _, lab, config = setup_lab()
    designate(lab, result(enqueue(lab, config)))
    body = batch(
        [
            manual(search={'parameterGrid': {'max_depth': [1, 2]}}),
            {'id': 'baselines', 'kind': 'baseline'},
        ]
    )
    body['executionOptions'] = {'autoUpdateBest': True, 'earlyStopping': True}
    jobs = enqueue(lab, body, 'experiment-batches')['experiments']
    assert len(jobs) == 12
    assert all(job['executionOptions'] == body['executionOptions'] for job in jobs)
    assert all(job['configuration']['earlyStopping'] is False for job in jobs)
