"""Native HPO generation, atomic launch boundaries and derived rankings."""

from copy import deepcopy

import pytest
from studio.db import Record, session, update
from studio.worker import recover
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def search(config, **overrides):
    return {
        'configuration': config,
        'parameterGrid': {'n_estimators': [2, 4], 'max_depth': [1, 2]},
        **overrides,
    }


def summaries(lab):
    return client.get(f'/api/v1/laboratories/{lab["id"]}/hpo-launches').json()


def test_cartesian_product_and_random_reproducibility():
    _, _, lab, config = setup_lab()
    original = deepcopy(config)
    launch = enqueue(lab, search(config), 'hpo-experiments')
    expected = [
        {'n_estimators': n, 'max_depth': depth} for n in [2, 4] for depth in [1, 2]
    ]
    assert [e['launch']['combination'] for e in launch['experiments']] == expected
    for trial in launch['experiments']:
        assert trial['configuration']['steps'] == original['steps']
        assert trial['configuration']['features'] == original['features']
    runs = [
        enqueue(
            lab,
            search(config, searchType='random', numSamples=3, randomSeed=17),
            'hpo-experiments',
        )
        for _ in range(2)
    ]
    assert [e['launch']['combination'] for e in runs[0]['experiments']] == [
        e['launch']['combination'] for e in runs[1]['experiments']
    ]
    assert len(runs[0]['experiments']) == 3
    assert summaries(lab)[0]['best'] is None


@pytest.mark.parametrize(
    'grid,options',
    [
        ({}, {}),
        ({'n_estimators': []}, {}),
        ({'n_estimators': [1, 1]}, {}),
        ({'n_jobs': [1, 2]}, {}),
        ({'n_estimators': list(range(257))}, {}),
        ({'a': list(range(101)), 'b': list(range(100))}, {'searchType': 'random'}),
        ({'n_estimators': [1, 2]}, {'searchType': 'random', 'numSamples': 3}),
        ({'n_estimators': [1, 2]}, {'primaryMetric': 'ROCAUC'}),
    ],
)
def test_invalid_hpo_is_atomic(grid, options):
    _, _, lab, config = setup_lab()
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/hpo-experiments',
        json=search(config, parameterGrid=grid, **options),
    )
    assert response.status_code == 422, response.text
    assert client.get(f'/api/v1/laboratories/{lab["id"]}/experiments').json() == []


def test_structured_parameters_and_draft_metadata():
    _, _, lab, config = setup_lab('binary')
    config.update(modelAlgorithm='RandomForest', hyperparameters={'n_estimators': 2})
    grid = {
        'class_weight': [{'0': 1, '1': 2}, {'0': 2, '1': 1}],
        'bootstrap': [True, False],
    }
    launch = enqueue(lab, search(config, parameterGrid=grid), 'hpo-experiments')
    assert len(launch['experiments']) == 4
    for trial in launch['experiments']:
        assert result(trial)['status'] == 'completed'
    config['editor'] = {
        'mode': 'hpo',
        'parameter': '',
        'values': [],
        'hpo': {
            'parameterGrid': grid,
            'searchType': 'random',
            'primaryMetric': 'Accuracy',
        },
    }
    saved = client.post(f'/api/v1/laboratories/{lab["id"]}/pipelines', json=config)
    assert saved.status_code == 201
    assert saved.json()['configuration'] == config
    for endpoint in ['experiments', 'previews']:
        assert (
            client.post(
                f'/api/v1/laboratories/{lab["id"]}/{endpoint}', json=config
            ).status_code
            == 422
        )


def test_failure_restart_and_deletion_update_summary():
    _, _, lab, config = setup_lab()
    config.update(modelAlgorithm='KNN', hyperparameters={})
    trials = enqueue(
        lab,
        search(
            config, parameterGrid={'n_neighbors': [1000, 1, 2, 3]}, primaryMetric='RMSE'
        ),
        'hpo-experiments',
    )['experiments']
    assert result(trials[0])['status'] == 'failed'
    with session() as db:
        update(db.get(Record, trials[1]['id']), status='running')
    recover()
    assert result(trials[2])['status'] == 'completed'
    summary = summaries(lab)[0]
    assert summary['provisional']
    assert summary['counts'] == {
        'queued': 1,
        'running': 0,
        'completed': 1,
        'stopped': 0,
        'failed': 1,
        'interrupted': 1,
    }
    assert summary['best']['experimentId'] == trials[2]['id']
    assert result(trials[3])['status'] == 'completed'
    best = summaries(lab)[0]['best']['experimentId']
    assert client.delete(f'/api/v1/records/{best}').status_code == 204
    summary = summaries(lab)[0]
    assert summary['total'] == 3 and not summary['provisional']
    assert summary['best']['experimentId'] != best


def test_metric_selection_excludes_other_searches_nonfinite_values_and_resolves_ties():
    _, _, lab, config = setup_lab()
    first = enqueue(lab, search(config, primaryMetric='MAE'), 'hpo-experiments')
    second = enqueue(lab, search(config), 'hpo-experiments')
    for trial in first['experiments'] + second['experiments']:
        assert result(trial)['status'] == 'completed'
    with session() as db:
        record = db.get(Record, lab['id'])
        table = deepcopy(record.data['results'])
        for row in table['rows']:
            row['cv_mean_score_1'] = -row['experiment_id']
            row['cv_mean_score_2'] = 10 if row['experiment_id'] <= 4 else 0
        update(record, results=table)
    summary = summaries(lab)[0]
    assert summary['best']['experimentId'] == first['experiments'][0]['id']
    with session() as db:
        record = db.get(Record, lab['id'])
        table = deepcopy(record.data['results'])
        for row in table['rows'][:4]:
            row['cv_mean_score_2'] = None
        update(record, results=table)
    assert summaries(lab)[0]['best'] is None


@pytest.mark.parametrize('options', [{}, {'primaryMetric': None}])
@pytest.mark.parametrize('search_type', ['grid', 'random'])
def test_search_without_metric_never_selects_a_winner(options, search_type):
    _, _, lab, config = setup_lab()
    trials = enqueue(
        lab,
        search(
            config,
            parameterGrid={'n_estimators': [2, 4]},
            searchType=search_type,
            **options,
        ),
        'hpo-experiments',
    )['experiments']
    assert all(trial['launch']['primaryMetric'] is None for trial in trials)
    for trial in trials:
        assert result(trial)['status'] == 'completed'
    summary = summaries(lab)[0]
    assert summary['counts']['completed'] == 2
    assert not summary['provisional']
    assert summary['best'] is None
    # Historical records may omit the field entirely.
    with session() as db:
        for trial in trials:
            record = db.get(Record, trial['id'])
            launch = deepcopy(record.data['launch'])
            launch.pop('primaryMetric')
            update(record, launch=launch)
    assert summaries(lab)[0]['best'] is None
