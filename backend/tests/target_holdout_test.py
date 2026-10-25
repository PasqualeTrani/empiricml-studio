"""Native target inversion, immutable holdout and child analysis integration."""

import joblib
import numpy as np
import polars as pl
import pytest
from dataset_fixture_test import materialize
from importance_test import snapshot
from studio.db import DATA_DIR
from studio.target import TRANSFORMS, transform_target
from studio.training import read_dataset
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


@pytest.mark.parametrize('name', TRANSFORMS)
def test_target_original_scale_and_persisted_predictor(name):
    _, dataset, lab, config = setup_lab()
    config.update(
        targetTransform=name, modelAlgorithm='DecisionTree', hyperparameters={}
    )
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']
    artifact = joblib.load(
        DATA_DIR / 'artifacts' / lab['id'] / completed['id'] / 'fold-1.joblib'
    )
    frame = read_dataset(dataset)
    predictions = artifact['predictor'].predict(frame.lazy())
    assert np.all(np.isfinite(predictions))
    assert max(predictions) > 100
    assert max(predictions) <= 160


@pytest.mark.parametrize(
    ('name', 'values'),
    [
        ('Log1pTarget', [-1, -2]),
        ('SquareTarget', [-1]),
        ('SqrtTarget', [-1]),
        ('ReciprocalTarget', [0]),
        ('CubeTarget', [1e200]),
    ],
)
def test_invalid_target(name, values):
    with pytest.raises(ValueError, match=f'{name}: {len(values)}'):
        transform_target(pl.DataFrame({'y': values}), name, 'y')


def upload_test(problem='regression'):
    data = 'x,z,y\n' + '\n'.join(
        f'{i},{i % 7},{i % 2 if problem == "binary" else 2 * i + 1}'
        for i in range(80, 100)
    )
    project = client.get('/api/v1/projects').json()[0]
    return materialize(client, project, 'test.csv', data)


@pytest.mark.parametrize('problem', ['regression', 'binary'])
def test_holdout_and_selection_are_isolated(problem):
    _, _, lab, config = setup_lab(problem)
    if problem == 'regression':
        config['targetTransform'] = 'Log1pTarget'
    source = result(enqueue(lab, config))
    test = upload_test(problem)
    path = f'/api/v1/laboratories/{lab["id"]}/test-dataset'
    assert client.put(path, json={'datasetId': test['id']}).status_code == 200
    assert client.put(path, json={'datasetId': test['id']}).status_code == 200
    assert client.put(path, json={'datasetId': lab['datasetId']}).status_code == 409
    assert client.delete(f'/api/v1/records/{test["id"]}').status_code == 409
    before = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    files = snapshot(DATA_DIR / 'artifacts' / lab['id'])
    selected = result(
        enqueue(lab, {'experimentId': source['id'], 'nIters': 1}, 'feature-selections')
    )
    assert selected['status'] == 'completed', selected['error']
    evaluated = result(enqueue(lab, {'experimentId': source['id']}, 'test-evaluations'))
    assert evaluated['status'] == 'completed', evaluated['error']
    assert len(evaluated['result']['metrics']) == len(lab['metrics'])
    assert len(evaluated['result']['folds']) == 1
    assert client.get(f'/api/v1/laboratories/{lab["id"]}').json() == before
    assert snapshot(DATA_DIR / 'artifacts' / lab['id']) == files
