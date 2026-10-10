from copy import deepcopy

import joblib
import numpy as np
import polars as pl
import pytest
from sklearn.pipeline import Pipeline
from studio.baselines import baseline_catalog, final_estimator, native_baselines
from studio.db import DATA_DIR, Record, session, update
from studio.estimator import PipelineEstimator
from studio.schemas import PipelineInput
from studio.training import create_model, model_frame, read_dataset
from studio.worker import process_one, recover
from validation_test import frame, protocol
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def base_body(config):
    return {
        key: config[key]
        for key in [
            'name',
            'description',
            'steps',
            'features',
            'classificationThreshold',
        ]
    }


@pytest.mark.parametrize('problem', ['binary', 'regression'])
def test_native_battery_recipes_and_execution(problem):
    _, dataset, lab, config = setup_lab(problem)
    config['classificationThreshold'] = 0.4
    launch = enqueue(lab, base_body(config), 'base-experiments')
    presets = baseline_catalog(problem)
    assert len(launch['experiments']) == 10
    assert [
        e['configuration']['baselinePreset'] for e in launch['experiments']
    ] == presets
    native = native_baselines(problem)
    for position, job in enumerate(launch['experiments'], 1):
        settings = job['configuration']
        recipe = settings['baselinePreset']
        model = create_model(settings, lab)
        original = native[recipe['id']]
        assert type(model) is type(original)
        actual = final_estimator(model).get_params()
        expected = final_estimator(original).get_params()
        adaptations = {
            'n_jobs',
            'device',
            'task_type',
            'thread_count',
            'verbose',
            'allow_writing_files',
            'probability',
            'early_stopping',
            'validation_fraction',
        }
        for key, value in expected.items():
            if key not in adaptations:
                assert actual[key] == value or (
                    isinstance(value, float) and np.isnan(value)
                )
        if 'n_jobs' in actual:
            assert actual['n_jobs'] == 2
        assert actual.get('early_stopping', False) is False
        assert not settings['earlyStopping']
        assert settings['classificationThreshold'] == 0.4
        assert job['launch'] == {
            'id': launch['launchId'],
            'type': 'baseline',
            'name': config['name'],
            'position': position,
            'total': 10,
        }
        completed = result(job)
        assert completed['status'] == 'completed', completed['error']
        assert completed['nativeExperimentId'] == position
        artifact = joblib.load(
            DATA_DIR / 'artifacts' / lab['id'] / job['id'] / 'fold-1.joblib'
        )
        assert type(artifact['model']) is type(original)
        if problem == 'binary':
            probabilities = artifact['model'].predict_proba(
                model_frame(read_dataset(dataset), settings['features'])
            )
            assert probabilities.shape == (80, 2)
            assert np.isfinite(probabilities).all()
            np.testing.assert_allclose(probabilities.sum(axis=1), 1, atol=1e-6)
        fold = completed['result']['folds'][0]
        assert fold['preprocessing'] == recipe['preprocessing']
        assert fold['effectiveParameters']
        if problem == 'binary' and settings['modelAlgorithm'] == 'SVM':
            assert fold['effectiveParameters']['probability'] is True
    detail = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    assert len(detail['results']['rows']) == 10
    assert detail['checkpoint']


def test_common_transforms_precede_baseline_preprocessing_per_fold(tmp_path):
    config = PipelineInput(
        features=['x_squared'],
        steps=[
            {
                'id': 'power',
                'transformer': 'PowerFeatures',
                'parameters': {'features': ['x'], 'suffix': '_squared'},
            }
        ],
    ).model_dump()
    config.update(
        modelAlgorithm='LinearRegression',
        baselinePreset=baseline_catalog('regression')[0],
    )
    lab = {**protocol('KFold'), 'problem': 'regression'}
    estimator = PipelineEstimator(config, lab, tmp_path)
    data = frame()
    for train in [data.head(10), data.tail(10)]:
        train = train.with_columns(
            pl.when(pl.col('x') == train['x'][0])
            .then(None)
            .otherwise(pl.col('x'))
            .alias('x')
        )
        estimator.fit(train.lazy())
        assert isinstance(estimator.model, Pipeline)
        scaler = estimator.model.named_steps['scaler']
        np.testing.assert_allclose(scaler.mean_, [(train['x'] ** 2).mean()])
        assert scaler.n_samples_seen_ == 10
    assert len(estimator.folds) == 2


def test_xgboost_multi_run_copies_only_selected_parameter():
    _, _, lab, config = setup_lab()
    config.update(name='Tree comparison', earlyStopping=True, earlyStoppingRounds=2)
    values = [100, 200, 300, 400, 500]
    launch = enqueue(
        lab,
        {'configuration': config, 'parameter': 'n_estimators', 'values': values},
        'multi-run-experiments',
    )
    for index, job in enumerate(launch['experiments']):
        expected = deepcopy(config)
        expected['hyperparameters']['n_estimators'] = values[index]
        expected['name'] = f'Tree comparison · n_estimators={values[index]}'
        assert job['configuration'] == expected
        assert job['launch']['value'] == values[index]
        assert job['launch']['position'] == index + 1


@pytest.mark.parametrize(
    'parameter,values',
    [
        ('n_estimators', [1]),
        ('n_estimators', [1, 1]),
        ('unknown', [1, 2]),
        ('n_jobs', [1, 2]),
        ('class_weight', [{'0': 1}, {'unencoded': 2}]),
    ],
)
def test_multi_run_validation_is_atomic(parameter, values):
    _, _, lab, config = setup_lab('binary')
    config.update(modelAlgorithm='RandomForest', hyperparameters={})
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/multi-run-experiments',
        json={
            'configuration': config,
            'parameter': parameter,
            'values': values,
        },
    )
    assert response.status_code == 422, response.text
    assert client.get(f'/api/v1/laboratories/{lab["id"]}/experiments').json() == []


@pytest.mark.parametrize(
    'parameter,values',
    [
        ('class_weight', [{'0': 1, '1': 2}, {'1': 3, '0': 1}]),
        ('bootstrap', [True, False]),
        ('criterion', ['gini', 'entropy']),
        ('ccp_alpha', [0, 0.1]),
    ],
)
def test_advanced_and_structured_values(parameter, values):
    _, _, lab, config = setup_lab('binary')
    config['modelAlgorithm'] = 'RandomForest'
    launch = enqueue(
        lab,
        {'configuration': config, 'parameter': parameter, 'values': values},
        'multi-run-experiments',
    )
    assert [
        job['configuration']['hyperparameters'][parameter]
        for job in launch['experiments']
    ] == values
    for job in launch['experiments']:
        assert result(job)['status'] == 'completed'


def test_failed_job_does_not_publish_or_block_later_jobs_and_restart_preserves_queue():
    _, _, lab, config = setup_lab()
    config.update(modelAlgorithm='KNN', hyperparameters={})
    launch = enqueue(
        lab,
        {'configuration': config, 'parameter': 'n_neighbors', 'values': [1000, 2, 3]},
        'multi-run-experiments',
    )
    first, second, third = launch['experiments']
    assert result(first)['status'] == 'failed'
    assert (
        client.get(f'/api/v1/laboratories/{lab["id"]}').json()['results']['rows'] == []
    )
    with session() as db:
        update(db.get(Record, second['id']), status='running')
    recover()
    assert client.get(f'/api/v1/jobs/{second["id"]}').json()['status'] == 'interrupted'
    completed = result(third)
    assert completed['status'] == 'completed'
    assert completed['nativeExperimentId'] == 1
    assert not process_one()


@pytest.mark.parametrize('mode', ['single', 'baseline', 'multi-run'])
def test_draft_metadata_is_separate_from_training(mode):
    _, _, lab, config = setup_lab()
    config['editor'] = {'mode': mode, 'parameter': 'n_estimators', 'values': [2, 4]}
    path = f'/api/v1/laboratories/{lab["id"]}'
    response = client.post(path + '/pipelines', json=config)
    assert response.status_code == 201
    assert response.json()['configuration'] == config
    assert client.get(path + '/pipelines').json()[0]['configuration'] == config
    for endpoint in ['experiments', 'previews']:
        assert client.post(path + '/' + endpoint, json=config).status_code == 422


def test_invalid_baseline_request_leaves_no_jobs():
    _, _, lab, config = setup_lab()
    body = base_body(config)
    body['features'] = ['y']
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/base-experiments', json=body
    )
    assert response.status_code == 422
    assert client.get(f'/api/v1/laboratories/{lab["id"]}/experiments').json() == []
