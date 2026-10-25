import joblib
import numpy as np
import polars as pl
import pytest
from empml import baselines
from studio.catalog import model_catalog, model_class, model_metadata
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR
from studio.estimator import PipelineEstimator
from studio.schemas import PipelineInput
from studio.training import create_model, model_frame
from validation_test import frame, protocol
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace

NEW_MODELS = [
    'KNN',
    'SVM',
    'RandomForest',
    'DecisionTree',
    'HistGradientBoosting',
    'MLP',
]


@pytest.mark.parametrize('problem', ['regression', 'binary'])
def test_model_catalog_matches_installed_baselines(problem):
    native = (
        baselines._regression_estimators()
        if problem == 'regression'
        else baselines._classification_estimators()
    )
    classes = {
        type(value.steps[-1][1] if hasattr(value, 'steps') else value)
        for value in native.values()
    }
    catalog = model_catalog(problem)
    assert len(catalog) == 10
    assert {model_class(name, problem) for name in catalog} == classes
    for name, parameters in catalog.items():
        cls = model_class(name, problem)
        assert [p['name'] for p in parameters if not p['advanced']] == expected_core(
            name, problem
        )
        assert set(cls().get_params()) <= {p['name'] for p in parameters}
        assert not any(p['name'] in {'args', 'kwargs'} for p in parameters)
    metadata = model_metadata(problem)
    assert {name for name, value in metadata.items() if value['earlyStopping']} == {
        'XGBoost',
        'LightGBM',
        'CatBoost',
        'HistGradientBoosting',
    }
    for value in metadata.values():
        assert set(value) == {'earlyStopping'}
    response = client.get(f'/api/v1/catalogs?problem={problem}')
    assert response.status_code == 200
    assert response.json()['modelMetadata'] == metadata
    transformers = {item['name'] for item in response.json()['transformers']}
    assert {'SimpleImputer', 'StandardScaler'} <= transformers


def native_parameters(algorithm):
    return {
        'LinearRegression': {'positive': True, 'tol': 0.001},
        'LogisticRegression': {'class_weight': {'0': 1, '1': 2}, 'tol': 0.001},
        'KNN': {'weights': 'distance', 'algorithm': 'brute', 'metric_params': {'p': 1}},
        'SVM': {'kernel': 'linear', 'cache_size': 50},
        'RandomForest': {'n_estimators': 3, 'random_state': 7},
        'DecisionTree': {'ccp_alpha': 0.01, 'random_state': 7},
        'HistGradientBoosting': {'max_iter': 4, 'max_bins': 32},
        'MLP': {
            'hidden_layer_sizes': [8, 4],
            'max_iter': 3,
            'tol': 0.001,
            'random_state': 7,
        },
    }[algorithm]


@pytest.mark.parametrize('problem', ['regression', 'binary'])
@pytest.mark.parametrize('family', ['linear', *NEW_MODELS])
def test_new_estimators_evaluate_and_restore_artifacts(problem, family):
    algorithm = (
        ('LinearRegression' if problem == 'regression' else 'LogisticRegression')
        if family == 'linear'
        else family
    )
    _, dataset, lab, config = setup_lab(problem)
    config.update(
        modelAlgorithm=algorithm, hyperparameters=native_parameters(algorithm)
    )
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']
    assert len(completed['result']['folds']) == 2
    saved = joblib.load(
        DATA_DIR / 'artifacts' / lab['id'] / completed['id'] / 'fold-1.joblib'
    )
    data = pl.read_parquet(dataset_path(dataset))
    X = model_frame(data, config['features'])
    prediction = (
        saved['model'].predict_proba(X)
        if problem == 'binary'
        else saved['model'].predict(X)
    )
    assert np.isfinite(prediction).all()
    if problem == 'binary':
        assert prediction.shape == (80, 2)
        np.testing.assert_allclose(prediction.sum(axis=1), 1)
    count = completed['result']['folds'][0]['fittedIterations']
    assert (count is None) == (algorithm in {'LinearRegression', 'KNN', 'DecisionTree'})
    assert completed['result']['folds'][0]['bestIteration'] is None
    restored = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    assert len(restored['results']['rows']) == 1
    assert len(completed['result']['details']['rows']) > 0
    # A second experiment must load and extend the committed native checkpoint.
    again = result(enqueue(lab, config))
    assert again['status'] == 'completed', again['error']
    assert again['nativeExperimentId'] > completed['nativeExperimentId']


@pytest.mark.parametrize('method', ['KFold', 'GroupKFold', 'TimeSeriesSplit'])
def test_hist_validation_is_external_and_transformations_fit_only_training(
    tmp_path, monkeypatch, method
):
    from studio.training import fit_model
    from studio.validation import ROW_ID, inner_split

    lab = protocol(method)
    config = PipelineInput(
        modelAlgorithm='HistGradientBoosting',
        features=['x'],
        earlyStopping=True,
        earlyStoppingRounds=2,
        hyperparameters={'max_iter': 5},
        steps=[
            {
                'id': 'scale',
                'transformer': 'StandardScaler',
                'parameters': {'features': ['x'], 'suffix': ''},
            }
        ],
    ).model_dump()
    data = frame()
    expected, held_out = inner_split(data, lab, config)
    captured = []

    def capture(model, train, inner, context):
        assert set(train[ROW_ID]) == set(expected[ROW_ID])
        assert set(inner[ROW_ID]) == set(held_out[ROW_ID])
        assert abs(train['x'].mean()) < 1e-6
        if method == 'GroupKFold':
            assert not set(train['group']) & set(inner['group'])
        if method == 'TimeSeriesSplit':
            assert train['date'].max() < inner['date'].min()
        original = model.fit

        def fit(X, y, **kwargs):
            assert len(kwargs['X_val']) == inner.height
            np.testing.assert_array_equal(kwargs['y_val'], inner['y'].to_numpy())
            captured.append(kwargs)
            return original(X, y, **kwargs)

        monkeypatch.setattr(model, 'fit', fit)
        fit_model(model, train, inner, context)
        monkeypatch.delattr(model, 'fit')

    monkeypatch.setattr('studio.target.fit_model', capture)
    estimator = PipelineEstimator(config, lab, tmp_path)
    estimator.fit(data.lazy())
    assert captured
    assert estimator.model.early_stopping is True
    assert estimator.model.n_iter_no_change == 2
    assert len(estimator.model.validation_score_) > 0
    assert estimator.folds[0]['bestIteration'] is None


@pytest.mark.parametrize(
    'algorithm,params',
    [
        ('KNN', {'metric': 'precomputed'}),
        ('SVM', {'kernel': 'precomputed'}),
        ('SVM', {'probability': False}),
        ('MLP', {'early_stopping': True}),
        ('HistGradientBoosting', {'validation_fraction': 0.3}),
        ('RandomForest', {'n_jobs': -1}),
        ('LogisticRegression', {'class_weight': {'cat': 2}}),
        ('DecisionTree', {'not_a_parameter': 2}),
    ],
)
def test_rejects_incompatible_model_parameters(algorithm, params):
    config = PipelineInput(
        modelAlgorithm=algorithm, hyperparameters=params
    ).model_dump()
    with pytest.raises(ValueError, match=algorithm):
        create_model(config, protocol('KFold'))


@pytest.mark.parametrize(
    'algorithm',
    [
        'LinearRegression',
        'LogisticRegression',
        'KNN',
        'SVM',
        'RandomForest',
        'DecisionTree',
        'MLP',
    ],
)
def test_rejects_unsupported_application_early_stopping(algorithm):
    config = PipelineInput(modelAlgorithm=algorithm, earlyStopping=True).model_dump()
    lab = {
        **protocol('KFold'),
        'problem': 'regression' if algorithm == 'LinearRegression' else 'binary',
    }
    with pytest.raises(ValueError, match='early stopping'):
        create_model(config, lab)


def test_native_stopping_disabled_and_class_weight_keys_normalized():
    for algorithm in ['HistGradientBoosting', 'MLP']:
        model = create_model(
            PipelineInput(modelAlgorithm=algorithm).model_dump(), protocol('KFold')
        )
        assert model.early_stopping is False
    config = PipelineInput(
        modelAlgorithm='LogisticRegression',
        hyperparameters={'class_weight': {'0': 1, '1': 3}},
    ).model_dump()
    assert create_model(config, protocol('KFold')).class_weight == {0: 1, 1: 3}
    assert config['hyperparameters']['class_weight'] == {'0': 1, '1': 3}


def test_data_and_parameter_failures_have_fold_and_model_context(tmp_path):
    data = frame().with_columns(pl.lit(float('nan')).alias('x'))
    config = PipelineInput(modelAlgorithm='KNN', features=['x']).model_dump()
    with pytest.raises(ValueError, match='Fold 1, model KNN'):
        PipelineEstimator(config, protocol('KFold'), tmp_path).fit(data.lazy())
    config['hyperparameters'] = {'n_neighbors': -2}
    with pytest.raises(ValueError, match='Fold 1, model KNN'):
        PipelineEstimator(config, protocol('KFold'), tmp_path).fit(frame().lazy())


def expected_core(name, problem):
    common = {
        'LinearRegression': 'fit_intercept positive',
        'LogisticRegression': 'C l1_ratio solver max_iter class_weight fit_intercept',
        'KNN': 'n_neighbors weights metric p',
        'SVM': 'C kernel gamma',
        'RandomForest': 'n_estimators criterion max_depth min_samples_split min_samples_leaf max_features bootstrap max_samples',
        'DecisionTree': 'criterion max_depth min_samples_split min_samples_leaf max_features ccp_alpha',
        'HistGradientBoosting': 'learning_rate max_iter max_leaf_nodes max_depth min_samples_leaf l2_regularization max_features',
        'MLP': 'hidden_layer_sizes activation solver alpha learning_rate_init batch_size max_iter',
        'XGBoost': 'n_estimators learning_rate max_depth min_child_weight subsample colsample_bytree reg_lambda reg_alpha',
        'LightGBM': 'n_estimators learning_rate num_leaves min_child_samples subsample subsample_freq colsample_bytree reg_lambda reg_alpha',
        'CatBoost': 'iterations learning_rate depth l2_leaf_reg random_strength',
    }
    extra = {
        ('SVM', 'regression'): ['epsilon'],
        ('HistGradientBoosting', 'regression'): ['loss'],
        **{
            (model, 'binary'): ['class_weight']
            for model in ['SVM', 'RandomForest', 'DecisionTree', 'HistGradientBoosting']
        },
    }
    return common[name].split() + extra.get((name, problem), [])


@pytest.mark.parametrize('problem', ['regression', 'binary'])
def test_hist_early_stopping_native_results(problem):
    _, _, lab, config = setup_lab(problem)
    config.update(
        modelAlgorithm='HistGradientBoosting',
        hyperparameters={'max_iter': 20, 'tol': 1e9},
        earlyStopping=True,
        earlyStoppingRounds=2,
    )
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']
    for fold in completed['result']['folds']:
        assert fold['fittedIterations'] == 2
        assert fold['bestIteration'] is None


@pytest.mark.parametrize(
    'problem,algorithm',
    [('regression', 'LogisticRegression'), ('binary', 'LinearRegression')],
)
def test_wrong_problem_is_rejected_before_execution(problem, algorithm):
    _, _, lab, config = setup_lab(problem)
    config.update(modelAlgorithm=algorithm, hyperparameters={})
    response = client.post(f'/api/v1/laboratories/{lab["id"]}/experiments', json=config)
    assert response.status_code == 422
    assert 'unavailable' in response.text
