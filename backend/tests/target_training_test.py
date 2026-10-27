"""Target encoding sees original units; inner validation uses transformed units."""

import numpy as np
import polars as pl
import pytest
from studio.estimator import PipelineEstimator
from studio.schemas import LaboratoryInput, PipelineInput
from studio.target import TRANSFORMS
from studio.training import read_dataset
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


@pytest.mark.parametrize(
    'algorithm', ['XGBoost', 'LightGBM', 'CatBoost', 'HistGradientBoosting']
)
def test_early_stopping_transform_and_preprocessing_order(
    algorithm, tmp_path, monkeypatch
):
    import studio.estimator as module
    import studio.target as target_module

    _, dataset, lab, config = setup_lab()
    config.update(
        modelAlgorithm=algorithm,
        hyperparameters={},
        targetTransform='Log1pTarget',
        earlyStopping=True,
        earlyStoppingRounds=2,
    )
    if algorithm == 'CatBoost':
        config['hyperparameters'] = {'iterations': 4}
    else:
        config['hyperparameters'] = {
            'max_iter' if algorithm == 'HistGradientBoosting' else 'n_estimators': 4
        }
    original_transform = module.transform_partitions
    original_fit = target_module.fit_model
    observed = {}

    def transform(train, others, context):
        observed['train'] = train
        observed['inner'] = others[0]
        assert train['y'].min() >= 1
        return original_transform(train, others, context)

    def fit(model, train, inner, context):
        np.testing.assert_allclose(train['y'], np.log1p(observed['train']['y']))
        np.testing.assert_allclose(inner['y'], np.log1p(observed['inner']['y']))
        return original_fit(model, train, inner, context)

    monkeypatch.setattr(module, 'transform_partitions', transform)
    monkeypatch.setattr(target_module, 'fit_model', fit)
    estimator = PipelineEstimator(config, lab, tmp_path)
    frame = read_dataset(dataset)
    estimator.fit(frame.lazy())
    assert observed['train'].height + observed['inner'].height == frame.height
    assert np.isfinite(estimator.predict(frame.lazy())).all()


def test_binary_target_transform_rejected():
    _, _, lab, config = setup_lab('binary')
    config['targetTransform'] = 'SquareTarget'
    response = client.post(f'/api/v1/laboratories/{lab["id"]}/experiments', json=config)
    assert response.status_code == 422


@pytest.fixture
def target_protocol():
    return LaboratoryInput(
        name='Validation',
        datasetId='in-memory',
        targetVariable='y',
        problem='regression',
        validationMethod='KFold',
        cvFolds=2,
        metrics=['RMSE', 'MAE', 'MSE'],
        permutations=20,
    ).model_dump()


@pytest.mark.parametrize('name', TRANSFORMS)
def test_native_inverse_is_applied_once(name, tmp_path, target_protocol):
    config = PipelineInput(
        modelAlgorithm='DecisionTree', features=['x'], targetTransform=name
    ).model_dump()
    frame = pl.DataFrame({'x': [1.0, 2.0, 3.0], 'y': [4.0, 9.0, 16.0]}).with_row_index(
        '__studio_row_id__'
    )
    estimator = PipelineEstimator(config, target_protocol, tmp_path).fit(frame.lazy())
    np.testing.assert_allclose(estimator.predict(frame.lazy()), frame['y'])


def test_target_transform_reaches_hpo_multi_and_importance():
    _, _, lab, config = setup_lab()
    config.update(targetTransform='Log1pTarget', hyperparameters={'n_estimators': 2})
    for kind, body in [
        ('hpo-experiments', {'parameterGrid': {'max_depth': [1, 2]}}),
        ('multi-run-experiments', {'parameter': 'max_depth', 'values': [1, 2]}),
    ]:
        launch = enqueue(lab, {'configuration': config, **body}, kind)
        for job in launch['experiments']:
            completed = result(job)
            assert completed['status'] == 'completed', completed['error']
            assert completed['configuration']['targetTransform'] == 'Log1pTarget'
    source = completed
    importance = result(
        enqueue(lab, {'experimentId': source['id'], 'nIters': 1}, 'feature-importances')
    )
    assert importance['status'] == 'completed', importance['error']


def test_cube_retains_negative_sign_and_native_inverse_failure(
    tmp_path, target_protocol
):
    from empml.errors import TargetTransformError

    config = PipelineInput(
        modelAlgorithm='DecisionTree', features=['x'], targetTransform='CubeTarget'
    ).model_dump()
    frame = pl.DataFrame({'x': [1.0, 2.0, 3.0], 'y': [-8.0, 0.0, 27.0]}).with_row_index(
        '__studio_row_id__'
    )
    estimator = PipelineEstimator(config, target_protocol, tmp_path).fit(frame.lazy())
    np.testing.assert_allclose(estimator.predict(frame.lazy()), frame['y'])
    config['targetTransform'] = 'ReciprocalTarget'
    frame = frame.with_columns(pl.Series('y', [-8.0, 2.0, 27.0]))
    estimator = PipelineEstimator(config, target_protocol, tmp_path).fit(frame.lazy())
    estimator.model.predict = lambda X: np.zeros(len(X))
    with pytest.warns(UserWarning), pytest.raises(TargetTransformError):
        estimator.predict(frame.lazy())
