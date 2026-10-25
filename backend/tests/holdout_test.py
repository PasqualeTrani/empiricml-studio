"""Holdout compatibility and association concurrency."""

from concurrent.futures import ThreadPoolExecutor

import polars as pl
import pytest
from dataset_fixture_test import materialize
from studio.holdout import validate_holdout
from target_holdout_test import upload_test
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def test_initial_attachment_and_concurrent_immutability():
    project, _, lab, _ = setup_lab()
    datasets = [upload_test(), upload_test()]
    path = f'/api/v1/laboratories/{lab["id"]}/test-dataset'
    with ThreadPoolExecutor(max_workers=2) as executor:
        responses = list(
            executor.map(
                lambda d: client.put(path, json={'datasetId': d['id']}), datasets
            )
        )
    assert sorted(r.status_code for r in responses) == [200, 409]
    body = {
        key: lab[key]
        for key in [
            'name',
            'datasetId',
            'targetVariable',
            'problem',
            'validationMethod',
            'metrics',
            'cvFolds',
        ]
    }
    body['testDatasetId'] = datasets[0]['id']
    response = client.post(f'/api/v1/projects/{project["id"]}/laboratories', json=body)
    assert response.status_code == 201, response.text
    assert response.json()['testDatasetId'] == datasets[0]['id']


@pytest.mark.parametrize(
    'change',
    [
        lambda f: f.drop('x'),
        lambda f: f.with_columns(pl.col('x').cast(pl.String)),
        lambda f: f.with_columns(pl.lit(None).alias('y')),
        lambda f: f.with_columns(pl.lit(float('inf')).alias('y')),
    ],
)
def test_reject_incompatible_test(change):
    lab = {'targetVariable': 'y', 'problem': 'regression', 'validationMethod': 'KFold'}
    frame = pl.DataFrame({'x': [1, 2], 'y': [2, 3]})
    with pytest.raises(ValueError):
        validate_holdout(frame, change(frame), lab)


def test_numeric_values_not_cast_to_training_integer():
    lab = {'targetVariable': 'y', 'problem': 'regression', 'validationMethod': 'KFold'}
    train = pl.DataFrame({'x': [1], 'y': [2]})
    test = pl.DataFrame({'x': [1.5], 'y': [2.5], 'extra': ['ok']})
    validate_holdout(train, test, lab)
    assert test['x'][0] == 1.5


def test_group_and_time_boundaries():
    lab = {
        'targetVariable': 'y',
        'problem': 'regression',
        'validationMethod': 'GroupKFold',
        'groupColumn': 'g',
        'dateColumn': 'd',
    }
    train = pl.DataFrame({'y': [1], 'g': ['train'], 'd': ['2025-01-01']})
    test = pl.DataFrame({'y': [2], 'g': ['test'], 'd': ['2025-01-02']})
    validate_holdout(train, test, lab)
    with pytest.raises(ValueError, match='disjoint'):
        validate_holdout(train, train, lab)
    lab['validationMethod'] = 'TimeSeriesSplit'
    validate_holdout(train, test, lab)
    with pytest.raises(ValueError, match='follow'):
        validate_holdout(train, train, lab)


def test_single_class_test_preserves_native_undefined_score():
    _, _, lab, config = setup_lab('binary')
    source = result(enqueue(lab, config))
    data = 'x,z,y\n' + '\n'.join(f'{i},0,0' for i in range(80, 100))
    test = materialize(client, {'id': lab['projectId']}, 'one.csv', data)
    attached = client.put(
        f'/api/v1/laboratories/{lab["id"]}/test-dataset', json={'datasetId': test['id']}
    )
    assert attached.status_code == 200
    outcome = result(enqueue(lab, {'experimentId': source['id']}, 'test-evaluations'))
    assert outcome['status'] == 'completed', outcome['error']
    assert outcome['result']['metrics'][0]['test'] is None


def test_unknown_class_rejected():
    lab = {'targetVariable': 'y', 'problem': 'binary', 'validationMethod': 'KFold'}
    with pytest.raises(ValueError, match='unknown'):
        validate_holdout(
            pl.DataFrame({'y': ['a', 'b']}), pl.DataFrame({'y': ['c']}), lab
        )


@pytest.mark.parametrize('early_stopping', [False, True])
def test_external_test_never_enters_fitting(early_stopping, monkeypatch):
    import studio.target as target_module

    _, _, lab, config = setup_lab()
    config.update(
        earlyStopping=early_stopping,
        earlyStoppingRounds=2,
        targetTransform='Log1pTarget',
    )
    source = result(enqueue(lab, config))
    test = upload_test()
    client.put(
        f'/api/v1/laboratories/{lab["id"]}/test-dataset', json={'datasetId': test['id']}
    )
    original = target_module.fit_model
    seen = []

    def fit(model, train, inner, context):
        seen.append(train.height)
        assert train['x'].max() < 80
        if early_stopping:
            assert inner['x'].max() < 80
            assert train.height + inner.height == 80
        else:
            assert inner is None and train.height == 80
        return original(model, train, inner, context)

    monkeypatch.setattr(target_module, 'fit_model', fit)
    evaluated = result(enqueue(lab, {'experimentId': source['id']}, 'test-evaluations'))
    assert evaluated['status'] == 'completed', evaluated['error']
    assert len(seen) == 1


def test_attachment_preserves_concurrently_published_checkpoint():
    from studio.db import Record, session, update
    from studio.holdout import attach_test_dataset

    _, _, lab, _ = setup_lab()
    test = upload_test()
    with session() as stale:
        record = stale.get(Record, lab['id'])
        assert record.data['checkpoint'] is None
        with session() as publisher:
            update(
                publisher.get(Record, lab['id']),
                checkpoint='published-during-validation',
            )
        attached = attach_test_dataset(stale, lab['id'], test['id'])
        assert attached['checkpoint'] == 'published-during-validation'
        assert attached['testDatasetId'] == test['id']
