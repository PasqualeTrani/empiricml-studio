"""Submission snapshots, atomic publication and native automatic test scores."""

import pytest
from empml.comparison import relative_performance
from studio.db import Record, session, update
from studio.experiment_evaluation import test_scores as summarize_scores
from studio.metrics import MINIMIZE
from studio.native_lab import metric_columns, restore_lab
from studio.worker import recover
from target_holdout_test import upload_test
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def attach(lab, problem='regression'):
    dataset = upload_test(problem)
    response = client.put(
        f'/api/v1/laboratories/{lab["id"]}/test-dataset',
        json={'datasetId': dataset['id']},
    )
    assert response.status_code == 200, response.text
    return dataset


def saved_lab(lab):
    return client.get(f'/api/v1/laboratories/{lab["id"]}').json()


@pytest.mark.parametrize(
    'name,cv,test,expected',
    [
        ('RMSE', 8, 10, 20),
        ('Accuracy', 0.9, 0.8, 12.5),
        ('RMSE', 12, 10, -20),
        ('Accuracy', 0.7, 0.8, -12.5),
        ('RMSE', 1, 3, 66.67),
        ('RMSE', 0, 0, None),
        ('RMSE', None, 1, None),
        ('RMSE', 1, None, None),
        ('RMSE', float('nan'), 1, None),
        ('RMSE', 1, float('inf'), None),
        ('RMSE', float('inf'), 1, None),
    ],
)
def test_native_relative_performance(name, cv, test, expected):
    evaluation = {'metrics': [{'name': name, 'cv': cv, 'test': test}]}
    values = summarize_scores(evaluation, 'external')['metrics'][0]
    assert values['cvOverfittingPercent'] == expected


def test_late_attachment_does_not_refit_old_or_queued_jobs(monkeypatch):
    import studio.experiment_evaluation as evaluation

    _, _, lab, config = setup_lab()
    old = result(enqueue(lab, config))
    queued = enqueue(lab, config)
    # Historical records without the new field have identical semantics.
    with session() as db:
        record = db.get(Record, queued['id'])
        record.data = {k: v for k, v in record.data.items() if k != 'testDatasetId'}
    attach(lab)
    recover()
    original = evaluation.evaluate_test
    calls = []

    def evaluate(*args):
        calls.append(args)
        return original(*args)

    monkeypatch.setattr(evaluation, 'evaluate_test', evaluate)
    assert result(queued)['result']['testEvaluation'] is None
    assert not calls
    current = result(enqueue(lab, config))
    assert current['status'] == 'completed', current['error']
    assert len(calls) == 1
    assert current['testDatasetId'] == saved_lab(lab)['testDatasetId']
    assert client.get(f'/api/v1/jobs/{old["id"]}').json() == old


@pytest.mark.parametrize(
    'problem,single', [('regression', False), ('regression', True), ('binary', False)]
)
def test_automatic_scores_match_native_refit(problem, single):
    _, _, lab, config = setup_lab(problem)
    if single:
        with session() as db:
            update(db.get(Record, lab['id']), metrics=['RMSE'])
        lab = saved_lab(lab)
    if problem == 'regression':
        config['targetTransform'] = 'Log1pTarget'
    test = attach(lab, problem)
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']
    evaluation = completed['result']['testEvaluation']
    assert evaluation['datasetId'] == test['id']
    manual = result(enqueue(lab, {'experimentId': completed['id']}, 'test-evaluations'))
    assert manual['status'] == 'completed', manual['error']
    assert evaluation == summarize_scores(manual['result'], test['id'])
    native = saved_lab(lab)
    columns = metric_columns(lab)
    for index, metric in enumerate(evaluation['metrics'], 1):
        cv = native['results']['rows'][0][columns.name('cv_mean_score', index)]
        assert metric['cvOverfittingPercent'] == relative_performance(
            metric['name'] in MINIMIZE, metric['testScore'], cv
        )
    assert not any('test_score' in c['name'] for c in native['results']['columns'])
    assert restore_lab(native).results.height == 1


def test_refit_failure_publishes_neither_result_nor_checkpoint(monkeypatch):
    _, _, lab, config = setup_lab()
    result(enqueue(lab, config))
    attach(lab)
    before = saved_lab(lab)

    def fail(*args):
        raise ValueError('Refit failed')

    with monkeypatch.context() as patch:
        patch.setattr('studio.experiment_evaluation.evaluate_test', fail)
        failed = result(enqueue(lab, config))
    assert failed['status'] == 'failed'
    assert failed['result'] is None and failed['nativeExperimentId'] is None
    after = saved_lab(lab)
    assert after['results'] == before['results']
    assert after['checkpoint'] == before['checkpoint']
    recover()
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']
    assert len(saved_lab(lab)['results']['rows']) == 2


def test_restart_during_refit_keeps_committed_state(monkeypatch):
    _, _, lab, config = setup_lab()
    attach(lab)
    job = enqueue(lab, config)

    def interrupted(*args):
        raise SystemExit('worker stopped during refit')

    monkeypatch.setattr('studio.experiment_evaluation.evaluate_test', interrupted)
    with pytest.raises(SystemExit):
        result(job)
    recover()
    interrupted_job = client.get(f'/api/v1/jobs/{job["id"]}').json()
    assert interrupted_job['status'] == 'interrupted'
    assert interrupted_job['result'] is None
    assert saved_lab(lab)['checkpoint'] is None
    assert saved_lab(lab)['results']['rows'] == []


def test_every_launch_snapshots_the_association():
    from batches_test import batch, manual
    from launches_test import base_body

    _, _, lab, config = setup_lab()
    dataset = attach(lab)
    launches = [
        enqueue(lab, base_body(config), 'base-experiments'),
        enqueue(
            lab,
            {'configuration': config, 'parameterGrid': {'max_depth': [1, 2]}},
            'hpo-experiments',
        ),
        enqueue(
            lab,
            batch(
                [
                    manual(),
                    manual('search', search={'parameterGrid': {'max_depth': [1, 2]}}),
                    {'id': 'battery', 'kind': 'baseline'},
                ]
            ),
            'experiment-batches',
        ),
    ]
    for launch in launches:
        assert all(
            job['testDatasetId'] == dataset['id'] for job in launch['experiments']
        )
    # Execute a baseline through the same automatic path as single/HPO jobs.
    completed = result(launches[0]['experiments'][0])
    assert completed['status'] == 'completed', completed['error']
    assert completed['result']['testEvaluation']['datasetId'] == dataset['id']


@pytest.mark.parametrize('early_stopping', [False, True])
def test_automatic_refit_excludes_external_rows(early_stopping, monkeypatch):
    import studio.target as target_module

    _, _, lab, config = setup_lab()
    config.update(
        earlyStopping=early_stopping,
        earlyStoppingRounds=2,
        targetTransform='Log1pTarget',
    )
    attach(lab)
    original = target_module.fit_model
    sizes = []

    def fit(model, train, inner, context):
        assert train['x'].max() < 80
        if inner is not None:
            assert inner['x'].max() < 80
        sizes.append(train.height + (inner.height if inner is not None else 0))
        return original(model, train, inner, context)

    monkeypatch.setattr(target_module, 'fit_model', fit)
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']
    assert sizes == [40, 40, 80]
