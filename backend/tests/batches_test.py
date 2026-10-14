"""Batch products preserve source order, search identity and atomic publication."""

import pytest
from hpo_test import summaries
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def batch(algorithms, targets=None):
    return {
        'common': {'name': 'Comparison', 'features': ['x']},
        'algorithms': algorithms,
        'targetTransforms': targets or [],
    }


def manual(identifier='tree', **values):
    return {
        'id': identifier,
        'kind': 'manual',
        'modelAlgorithm': 'DecisionTree',
        **values,
    }


def test_acceptance_product_and_metadata():
    _, _, lab, _ = setup_lab()
    body = batch(
        [
            manual('fixed'),
            manual(
                'grid',
                search={
                    'parameterGrid': {
                        'max_depth': [1, 2],
                        'min_samples_leaf': [1, 2, 3],
                    }
                },
            ),
            {'id': 'native', 'kind': 'baseline'},
        ],
        [None, 'Log1pTarget'],
    )
    launch = enqueue(lab, body, 'experiment-batches')
    experiments = launch['experiments']
    assert len(experiments) == 34
    assert [e['batch']['position'] for e in experiments] == list(range(1, 35))
    assert all(e['batch']['id'] == launch['batchId'] for e in experiments)
    assert [e['configuration']['targetTransform'] for e in experiments[:2]] == [
        None,
        'Log1pTarget',
    ]
    assert len(summaries(lab)) == 2
    assert all(summary['total'] == 6 for summary in summaries(lab))
    assert len({e['configuration']['baselinePresetId'] for e in experiments[14:]}) == 10


def test_random_trials_reused_for_targets_and_reproducible():
    _, _, lab, _ = setup_lab()
    body = batch(
        [
            manual(
                search={
                    'parameterGrid': {'max_depth': [1, 2, 3, 4]},
                    'searchType': 'random',
                    'numSamples': 3,
                    'randomSeed': 19,
                }
            )
        ],
        ['Log1pTarget', None],
    )
    runs = [enqueue(lab, body, 'experiment-batches')['experiments'] for _ in range(2)]
    combinations = [[e['launch']['combination'] for e in run] for run in runs]
    assert combinations[0] == combinations[1]
    assert combinations[0][:3] == combinations[0][3:]
    assert len({e['launch']['id'] for e in runs[0]}) == 2


@pytest.mark.parametrize('count,status', [(256, 202), (257, 422)])
def test_total_limit(count, status):
    _, _, lab, _ = setup_lab()
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/experiment-batches',
        json=batch(
            [
                manual(search={'parameterGrid': {'max_depth': list(range(1, count))}}),
                manual('fixed'),
            ]
        ),
    )
    assert response.status_code == status, response.text
    assert len(client.get(f'/api/v1/laboratories/{lab["id"]}/experiments').json()) == (
        count if status == 202 else 0
    )


@pytest.mark.parametrize(
    'algorithms,targets',
    [
        ([manual(), manual('invalid', hyperparameters={'n_jobs': 10})], []),
        ([manual(), manual()], []),
        ([{'id': 'a', 'kind': 'baseline'}, {'id': 'b', 'kind': 'baseline'}], []),
        ([manual()], [None, None]),
        ([manual()], ['Invalid']),
        ([manual(search={'parameterGrid': {'max_depth': [1, 1]}})], []),
        ([manual(search={'parameterGrid': {'max_depth': []}})], []),
        (
            [
                manual(
                    hyperparameters={'max_depth': 1},
                    search={'parameterGrid': {'max_depth': [2]}},
                )
            ],
            [],
        ),
        (
            [
                manual(
                    search={
                        'parameterGrid': {
                            'max_depth': list(range(101)),
                            'min_samples_leaf': list(range(100)),
                        },
                        'searchType': 'random',
                    }
                )
            ],
            [],
        ),
    ],
)
def test_invalid_batch_publishes_nothing(algorithms, targets):
    _, _, lab, _ = setup_lab()
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/experiment-batches',
        json=batch(algorithms, targets),
    )
    assert response.status_code == 422, response.text
    assert client.get(f'/api/v1/laboratories/{lab["id"]}/experiments').json() == []


def test_binary_targets_and_structured_values():
    _, _, lab, _ = setup_lab('binary')
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/experiment-batches',
        json=batch([manual()], ['Log1pTarget']),
    )
    assert response.status_code == 422
    experiments = enqueue(
        lab,
        batch(
            [
                manual(
                    modelAlgorithm='MLP',
                    hyperparameters={'hidden_layer_sizes': [64, 32]},
                    search={'parameterGrid': {'shuffle': [False, True]}},
                )
            ]
        ),
        'experiment-batches',
    )['experiments']
    assert all(
        e['configuration']['hyperparameters']['hidden_layer_sizes'] == [64, 32]
        for e in experiments
    )
    assert experiments[0]['configuration']['hyperparameters']['shuffle'] is False


def test_failures_are_independent_and_summaries_separate():
    _, _, lab, _ = setup_lab()
    experiments = enqueue(
        lab,
        batch(
            [
                manual(
                    modelAlgorithm='KNN',
                    search={
                        'parameterGrid': {'n_neighbors': [1000, 1]},
                        'primaryMetric': 'RMSE',
                    },
                )
            ],
            [None, 'Log1pTarget'],
        ),
        'experiment-batches',
    )['experiments']
    assert [result(e)['status'] for e in experiments] == [
        'failed',
        'completed',
        'failed',
        'completed',
    ]
    groups = summaries(lab)
    assert len(groups) == 2
    assert [g['best']['experimentId'] for g in groups] == [
        experiments[1]['id'],
        experiments[3]['id'],
    ]


def test_structured_candidates_and_explicit_falsy_fixed_values():
    _, _, lab, _ = setup_lab()
    algorithms = [
        manual(
            modelAlgorithm='MLP',
            hyperparameters={'alpha': 0, 'shuffle': False, 'random_state': None},
            search={'parameterGrid': {'hidden_layer_sizes': [[64], [64, 32]]}},
        )
    ]
    experiments = enqueue(lab, batch(algorithms), 'experiment-batches')['experiments']
    assert [e['configuration']['hyperparameters'] for e in experiments] == [
        {
            'alpha': 0,
            'shuffle': False,
            'random_state': None,
            'hidden_layer_sizes': shape,
        }
        for shape in [[64], [64, 32]]
    ]


@pytest.mark.parametrize('options', [{}, {'primaryMetric': None}])
@pytest.mark.parametrize('search_type', ['grid', 'random'])
def test_completed_batch_without_metric_has_no_winner(options, search_type):
    _, _, lab, _ = setup_lab()
    experiments = enqueue(
        lab,
        batch(
            [
                manual(
                    search={
                        'parameterGrid': {'max_depth': [1, 2]},
                        'searchType': search_type,
                        **options,
                    }
                )
            ],
            [None, 'Log1pTarget'],
        ),
        'experiment-batches',
    )['experiments']
    assert all(e['launch']['primaryMetric'] is None for e in experiments)
    assert all(result(e)['status'] == 'completed' for e in experiments)
    groups = summaries(lab)
    assert len(groups) == 2
    assert all(g['counts']['completed'] == 2 and g['best'] is None for g in groups)
