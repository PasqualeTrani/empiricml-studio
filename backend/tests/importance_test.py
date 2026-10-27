"""Final-feature importance preserves fold training and original artifacts."""

import hashlib

import numpy as np
import polars as pl
import pytest
from empml.pipeline import Pipeline
from sqlalchemy import select
from studio.db import DATA_DIR, Record, session, update
from studio.estimator import PipelineEstimator
from studio.importance import summarize_importance
from studio.importance_pipeline import ImportancePipeline, SavedImportancePipeline
from studio.native_lab import create_lab
from studio.schemas import LaboratoryInput, PipelineInput
from studio.validation import ROW_ID
from studio.worker import recover
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


def generated_case(tmp_path):
    lab = LaboratoryInput(
        name='Validation',
        datasetId='in-memory',
        targetVariable='y',
        problem='regression',
        validationMethod='KFold',
        cvFolds=2,
        metrics=['RMSE', 'MAE', 'MSE'],
        permutations=20,
    ).model_dump()
    features = [f'x{i}' for i in range(10)]
    rng = np.random.default_rng(42)
    frame = pl.DataFrame({name: rng.normal(size=80) for name in features})
    frame = frame.with_columns(
        (pl.col('x0') ** 2 + pl.col('x1')).alias('y')
    ).with_row_index(ROW_ID)
    config = PipelineInput(
        modelAlgorithm='RandomForest',
        hyperparameters={'n_estimators': 4, 'random_state': 0},
        features=features + [f'{name}_sq' for name in features],
        steps=[
            {
                'id': 'square',
                'transformer': 'PowerFeatures',
                'parameters': {'features': features, 'suffix': '_sq'},
            }
        ],
    ).model_dump()
    native = create_lab(
        frame,
        {**lab, 'id': str(tmp_path)},
        [(np.arange(40), np.arange(40, 80)), (np.arange(40, 80), np.arange(40))],
    )
    return native, lab, config


def test_opaque_estimator_cannot_analyze_generated_features(tmp_path):
    native, lab, config = generated_case(tmp_path)
    opaque = Pipeline([('model', PipelineEstimator(config, lab, tmp_path))])
    with pytest.raises(ValueError, match='Features not found after preprocessing'):
        native.permutation_feature_importance(
            opaque, config['features'], n_iters=1, verbose=False
        )


def test_ten_inputs_twenty_final_features(tmp_path):
    native, lab, config = generated_case(tmp_path)
    pipeline = ImportancePipeline(config, lab, tmp_path)
    table = native.permutation_feature_importance(
        pipeline, config['features'], n_iters=1, verbose=False
    )
    assert table.columns == config['features'] + ['fold_number']
    assert table.height == 2
    assert len(pipeline.estimator.folds) == 2
    assert pipeline['model'].features == config['features']


def snapshot(directory):
    return {
        str(path): hashlib.sha256(path.read_bytes()).hexdigest()
        for path in directory.rglob('*')
        if path.is_file()
    }


@pytest.mark.parametrize('problem', ['regression', 'binary'])
@pytest.mark.parametrize('baseline', [False, True])
def test_analysis_isolation_and_persistence(problem, baseline, monkeypatch):
    _, _, lab, config = setup_lab(problem)
    config.update(
        earlyStopping=True, earlyStoppingRounds=2, classificationThreshold=0.7
    )
    if baseline:
        from studio.baselines import baseline_catalog

        config.update(
            modelAlgorithm='LogisticRegression'
            if problem == 'binary'
            else 'LinearRegression',
            hyperparameters={},
            earlyStopping=False,
        )
    job = enqueue(lab, config)
    if baseline:
        with session() as db:
            record = db.get(Record, job['id'])
            update(
                record,
                configuration={
                    **config,
                    'baselinePreset': baseline_catalog(problem)[0],
                },
            )
    completed = result(job)
    assert completed['status'] == 'completed', completed['error']
    before = client.get(f'/api/v1/laboratories/{lab["id"]}').json()
    files = snapshot(DATA_DIR / 'artifacts' / lab['id'])
    analysis = enqueue(
        lab, {'experimentId': job['id'], 'nIters': 1}, 'feature-importances'
    )
    assert analysis['configuration'] == completed['configuration']

    def forbidden(*args, **kwargs):
        raise AssertionError('Saved analysis must not fit models or transformers')

    monkeypatch.setattr(PipelineEstimator, 'fit', forbidden)
    monkeypatch.setattr('studio.target.ModelTraining.fit', forbidden)
    outcome = result(analysis)
    assert outcome['status'] == 'completed', outcome['error']
    assert len(outcome['result']['features']) == 1
    assert outcome['metric'] == lab['metrics'][0]
    assert snapshot(DATA_DIR / 'artifacts' / lab['id']) == files
    assert client.get(f'/api/v1/laboratories/{lab["id"]}').json() == before
    assert client.get(f'/api/v1/jobs/{job["id"]}').json() == completed
    history = client.get(f'/api/v1/laboratories/{lab["id"]}/feature-importances').json()
    assert history[0]['status'] == 'completed'
    assert 'result' not in history[0] and 'configuration' not in history[0]
    recover()
    assert client.get(f'/api/v1/jobs/{analysis["id"]}').json() == outcome


def test_active_analysis_protects_ancestors_and_restart_preserves_queue():
    project, _, lab, config = setup_lab()
    job = result(enqueue(lab, config))
    first = enqueue(lab, {'experimentId': job['id']}, 'feature-importances')
    second = enqueue(
        lab, {'experimentId': job['id'], 'nIters': 1}, 'feature-importances'
    )
    for record in [project, lab, job]:
        assert client.delete(f'/api/v1/records/{record["id"]}').status_code == 409
    with session() as db:
        update(db.get(Record, first['id']), status='running')
    recover()
    assert client.get(f'/api/v1/jobs/{first["id"]}').json()['status'] == 'interrupted'
    assert result(second)['status'] == 'completed'
    assert client.delete(f'/api/v1/records/{job["id"]}').status_code == 204
    assert client.get(f'/api/v1/jobs/{first["id"]}').status_code == 404
    assert (
        client.get(f'/api/v1/laboratories/{lab["id"]}/feature-importances').json() == []
    )


def test_failure_publishes_no_partial_result_and_preserves_saved_files(monkeypatch):
    _, _, lab, config = setup_lab()
    source = result(enqueue(lab, config))
    files = snapshot(DATA_DIR / 'artifacts' / lab['id'])

    def fail(self, lf, **kwargs):
        raise ValueError('Saved analysis failed')

    monkeypatch.setattr(SavedImportancePipeline, 'fit', fail)
    job = result(enqueue(lab, {'experimentId': source['id']}, 'feature-importances'))
    assert job['status'] == 'failed' and job['result'] is None
    assert snapshot(DATA_DIR / 'artifacts' / lab['id']) == files


def test_finite_fold_mean_preserves_negative_and_undefined_values():
    table = pl.DataFrame(
        {'a': [-10.0, float('inf'), 2.0], 'b': [None, float('nan'), None]}
    )
    assert summarize_importance(table, ['a', 'b']) == [
        {'feature': 'a', 'mean': -4.0, 'finiteFolds': 2, 'folds': [-10.0, None, 2.0]},
        {'feature': 'b', 'mean': None, 'finiteFolds': 0, 'folds': [None, None, None]},
    ]


def test_invalid_analysis_iterations():
    _, _, lab, config = setup_lab()
    job = result(enqueue(lab, config))
    assert job['status'] == 'completed', job['error']
    with session() as db:
        records_before = set(db.scalars(select(Record.id)))
    for iterations in [0, 101, 1.5, True]:
        response = client.post(
            f'/api/v1/laboratories/{lab["id"]}/feature-importances',
            json={'experimentId': job['id'], 'nIters': iterations},
        )
        context = f'nIters={iterations!r}: {response.text}'
        assert response.status_code == 422, context
        assert any(
            error['loc'] == ['body', 'nIters'] for error in response.json()['detail']
        ), context
        with session() as db:
            assert set(db.scalars(select(Record.id))) == records_before, context


def test_analysis_requires_completed_experiment_in_same_laboratory():
    _, _, lab, config = setup_lab()
    job = enqueue(lab, config)
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/feature-importances',
            json={'experimentId': job['id']},
        ).status_code
        == 422
    )
    result(job)
    _, _, other, _ = setup_lab()
    assert (
        client.post(
            f'/api/v1/laboratories/{other["id"]}/feature-importances',
            json={'experimentId': job['id']},
        ).status_code
        == 422
    )


def test_permutations_change_only_one_materialized_feature(tmp_path, monkeypatch):
    from studio.importance_pipeline import FittedPredictor

    native, lab, config = generated_case(tmp_path)
    config['features'] = ['x0', 'x0_sq']
    observed = []
    predict = FittedPredictor.predict

    def capture(self, df):
        observed.append(df.collect())
        return predict(self, df)

    monkeypatch.setattr(FittedPredictor, 'predict', capture)
    native.permutation_feature_importance(
        ImportancePipeline(config, lab, tmp_path),
        config['features'],
        n_iters=1,
        verbose=False,
    )
    for baseline, shuffled_raw, shuffled_derived in [observed[:3], observed[3:]]:
        assert baseline['x0_sq'].equals(shuffled_raw['x0_sq'])
        assert not baseline['x0'].equals(shuffled_raw['x0'])
        assert baseline['x0'].equals(shuffled_derived['x0'])
        assert not baseline['x0_sq'].equals(shuffled_derived['x0_sq'])
        for other in ['y', ROW_ID, 'x1']:
            assert baseline[other].equals(shuffled_raw[other])
            assert baseline[other].equals(shuffled_derived[other])


def test_overwritten_features_and_training_only_preprocessing(tmp_path):
    native, lab, config = generated_case(tmp_path)
    config['features'] = ['x0']
    config['steps'] = [
        {
            'id': 'scale',
            'transformer': 'StandardScaler',
            'parameters': {'features': ['x0']},
        }
    ]
    pipeline = ImportancePipeline(config, lab, tmp_path)
    table = native.permutation_feature_importance(
        pipeline, ['x0'], n_iters=1, verbose=False
    )
    assert table.columns == ['x0', 'fold_number']
    # The final fold trains on the second half; evaluation rows cannot affect scaling.
    transformer = pipeline.estimator.transformers[0]
    train = native.train.collect().tail(40)
    transformed = transformer.transform(train.lazy()).collect()
    assert abs(transformed['x0'].mean()) < 1e-10
    assert pipeline.estimator.folds[-1]['schema'][0]['replaced'] == ['x0']
