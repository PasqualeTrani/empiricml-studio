import io

import numpy as np
import polars as pl
import pytest
from fastapi.testclient import TestClient
from sklearn import metrics as sk
from sqlalchemy import delete
from studio.api import app
from studio.db import Record, session
from studio.metrics import MetricAdapter, score
from studio.schemas import PipelineInput
from studio.worker import process_one, recover

client = TestClient(app)


@pytest.fixture(autouse=True)
def empty_workspace():
    with session() as db:
        db.execute(delete(Record))


def setup_lab(problem='regression', algorithm='XGBoost', comparison_mode='threshold'):
    project = client.post('/api/v1/projects', json={'name': 'Research'}).json()
    data = 'x;z;y\n' + '\n'.join(
        f'{i};{i % 7};{i % 2 if problem == "binary" else 2 * i + 1}' for i in range(80)
    )
    response = client.post('/api/v1/datasets', files={'file': ('../../data.csv', data)})
    assert response.status_code == 201, response.text
    dataset = response.json()
    protocol = {
        'name': 'Validation',
        'comparisonMode': comparison_mode,
        'permutations': 20,
        'datasetId': dataset['id'],
        'targetVariable': 'y',
        'problem': problem,
        'validationMethod': 'StratifiedKFold' if problem == 'binary' else 'KFold',
        'cvFolds': 2,
        'metrics': ['ROC-AUC', 'Accuracy', 'Log-Loss']
        if problem == 'binary'
        else ['RMSE', 'MAE', 'R2'],
    }
    response = client.post(
        f'/api/v1/projects/{project["id"]}/laboratories', json=protocol
    )
    assert response.status_code == 201, response.text
    config = PipelineInput(
        modelAlgorithm=algorithm,
        features=['x'],
        hyperparameters={
            'iterations' if algorithm == 'CatBoost' else 'n_estimators': 4
        },
    ).model_dump()
    return project, dataset, response.json(), config


def enqueue(lab, config, kind='experiments'):
    response = client.post(f'/api/v1/laboratories/{lab["id"]}/{kind}', json=config)
    assert response.status_code == 202, response.text
    return response.json()


def result(job):
    assert process_one()
    return client.get(f'/api/v1/jobs/{job["id"]}').json()


def test_empty_start_and_catalog():
    assert client.get('/api/v1/projects').json() == []
    assert client.get('/api/v1/datasets').json() == []
    catalog = client.get('/api/v1/catalogs').json()
    names = {t['name'] for t in catalog['transformers']}
    assert {'AvgFeatures', 'DummyEncoder', 'GenerateLags', 'PCATransformer'} <= names
    assert 'reg_alpha' not in {p['name'] for p in catalog['models']['CatBoost']}


@pytest.mark.parametrize('algorithm', ['XGBoost', 'LightGBM', 'CatBoost'])
@pytest.mark.parametrize('problem', ['regression', 'binary'])
def test_real_training(problem, algorithm):
    _, _, lab, config = setup_lab(problem, algorithm)
    config['earlyStopping'] = True
    config['earlyStoppingRounds'] = 2
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed.get('error')
    assert len(completed['result']['folds']) == 2
    assert completed['result']['versions']['empiricml'] == '0.2.2'
    table = client.get(f'/api/v1/laboratories/{lab["id"]}').json()['results']
    assert table['rows'][0]['mean_train_time_s'] > 0


def test_drafts_and_protected_features():
    _, _, lab, config = setup_lab()
    config['features'] = []
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/pipelines', json=config
        ).status_code
        == 201
    )
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/experiments', json=config
        ).status_code
        == 422
    )
    config['features'] = ['y']
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/experiments', json=config
        ).status_code
        == 422
    )
    config['features'] = ['x', 'x']
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/experiments', json=config
        ).status_code
        == 422
    )


def test_generated_feature_order_and_preview_isolation():
    _, _, lab, config = setup_lab()
    config['steps'] = [
        {
            'id': 'a',
            'transformer': 'PowerFeatures',
            'parameters': {'features': ['x'], 'suffix': '_squared'},
        },
        {
            'id': 'b',
            'transformer': 'PowerFeatures',
            'parameters': {'features': ['x_squared'], 'suffix': '_again'},
        },
    ]
    config['features'] = ['x_squared_again']
    preview = result(enqueue(lab, config, 'previews'))
    assert preview['status'] == 'completed', preview['error']
    assert 'x_squared_again' in {c['name'] for c in preview['result']['columns']}
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']
    config['steps'].reverse()
    failed = result(enqueue(lab, config))
    assert failed['status'] == 'failed'
    assert 'step 1' in failed['error'] and 'x_squared' in failed['error']


def test_missing_features_and_overwrite_errors():
    _, _, lab, config = setup_lab()
    config['features'] = ['not present']
    failed = result(enqueue(lab, config))
    assert 'Fold 1, model: missing features' in failed['error']
    config['features'] = ['x']
    config['steps'] = [
        {
            'id': 'a',
            'transformer': 'AvgFeatures',
            'parameters': {'features': ['x'], 'new_feature': 'y'},
        }
    ]
    response = client.post(f'/api/v1/laboratories/{lab["id"]}/experiments', json=config)
    assert response.status_code == 422
    assert 'protected' in response.text


def test_queue_recovery_deletion_and_persistence():
    project, dataset, lab, config = setup_lab()
    job = enqueue(lab, config)
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 409
    assert client.delete(f'/api/v1/records/{dataset["id"]}').status_code == 409
    recover()
    assert client.get(f'/api/v1/jobs/{job["id"]}').json()['status'] == 'queued'
    with session() as db:
        record = db.get(Record, job['id'])
        record.data = {**record.data, 'status': 'running'}
    recover()
    assert client.get(f'/api/v1/jobs/{job["id"]}').json()['status'] == 'interrupted'
    assert not process_one()
    assert (
        TestClient(app)
        .get('/api/v1/projects')
        .json()[0]['laboratories'][0]['experiments'][0]['id']
        == job['id']
    )
    assert client.delete(f'/api/v1/records/{project["id"]}').status_code == 204


def test_parquet_upload_and_separator_correction():
    buffer = io.BytesIO()
    pl.DataFrame({'a': [1, 2], 'target': [0, 1]}).write_parquet(buffer)
    response = client.post(
        '/api/v1/datasets', files={'file': ('sample.parquet', buffer.getvalue())}
    )
    assert response.status_code == 201
    assert response.json()['rows'] == 2
    assert (
        client.post('/api/v1/datasets', files={'file': ('file.exe', b'x')}).status_code
        == 422
    )
    response = client.post(
        '/api/v1/datasets',
        data={'separator': '|'},
        files={'file': ('sample.csv', 'a|b\n1|2\n')},
    )
    assert [c['name'] for c in response.json()['columns']] == ['a', 'b']


def test_metrics_match_sklearn_and_native_permutation_adapter():
    truth = np.array([0, 1, 0, 1])
    probs = np.array([0.1, 0.7, 0.6, 0.9])
    assert score('Accuracy', truth, probs) == sk.accuracy_score(truth, probs >= 0.5)
    assert score('ROC-AUC', truth, probs) == sk.roc_auc_score(truth, probs)
    assert score('Brier Score', truth, probs) == sk.brier_score_loss(truth, probs)
    adapter = MetricAdapter('Accuracy')
    assert (
        adapter.compute_metric(pl.DataFrame({'y': truth, 'p': probs}).lazy(), 'y', 'p')
        == 0.75
    )


@pytest.mark.parametrize('mode', ['threshold', 'statistical'])
def test_native_comparison(mode):
    _, _, lab, config = setup_lab(comparison_mode=mode)
    a = result(enqueue(lab, config))
    config['hyperparameters']['n_estimators'] = 8
    b = result(enqueue(lab, config))
    response = client.post(
        f'/api/v1/laboratories/{lab["id"]}/comparisons',
        json={'referenceId': a['id'], 'candidateId': b['id']},
    )
    assert response.status_code == 200, response.text
    assert set(response.json()['metrics']) == set(lab['metrics'])


def test_upload_limit(monkeypatch):
    monkeypatch.setattr('studio.datasets.MAX_UPLOAD_BYTES', 3)
    response = client.post(
        '/api/v1/datasets', files={'file': ('sample.csv', b'a\n1\n')}
    )
    assert response.status_code == 413
    assert client.get('/api/v1/datasets').json() == []


def test_required_transformer_parameters_are_rejected_before_enqueueing():
    _, _, lab, config = setup_lab()
    config['steps'] = [
        {'id': 'a', 'transformer': 'AvgFeatures', 'parameters': {'features': ['x']}}
    ]
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/experiments', json=config
        ).status_code
        == 422
    )


@pytest.mark.parametrize('algorithm', ['XGBoost', 'LightGBM', 'CatBoost'])
def test_preserves_categorical_model_inputs(algorithm):
    _, dataset, lab, config = setup_lab('binary', algorithm)
    from studio.db import DATA_DIR

    path = DATA_DIR / 'datasets' / f'{dataset["id"]}.parquet'
    frame = pl.read_parquet(path).with_columns(
        pl.col('z').cast(pl.String).alias('category')
    )
    frame.write_parquet(path)
    config['features'] = ['x', 'category']
    completed = result(enqueue(lab, config))
    assert completed['status'] == 'completed', completed['error']


def test_fold_dependent_generated_schema_fails_with_context(monkeypatch):
    _, dataset, lab, config = setup_lab()
    from studio.db import DATA_DIR

    path = DATA_DIR / 'datasets' / f'{dataset["id"]}.parquet'
    frame = pl.read_parquet(path).with_columns(
        pl.Series('category', ['rare'] + ['common'] * 79)
    )
    frame.write_parquet(path)
    monkeypatch.setattr(
        'studio.experiments.splits',
        lambda frame, lab: [
            (np.arange(40), np.arange(40, 80)),
            (np.arange(40, 80), np.arange(40)),
        ],
    )
    config['steps'] = [
        {
            'id': 'a',
            'transformer': 'DummyEncoder',
            'parameters': {'features': ['category']},
        }
    ]
    config['features'] = ['category_dummy_rare']
    completed_preview = result(enqueue(lab, config, 'previews'))
    assert completed_preview['status'] == 'completed'
    failed = result(enqueue(lab, config))
    assert failed['status'] == 'failed'
    assert 'Fold 2, model: missing features' in failed['error']
    assert 'category_dummy_rare' in failed['error']
