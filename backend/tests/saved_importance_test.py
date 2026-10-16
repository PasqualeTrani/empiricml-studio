"""Saved-fold analysis never fits or regenerates the evaluation protocol."""

import pytest
from studio.estimator import PipelineEstimator
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


@pytest.mark.parametrize('problem', ['regression', 'binary'])
def test_saved_analysis_never_fits_or_splits(monkeypatch, problem):
    _, _, lab, config = setup_lab(problem)
    source = result(enqueue(lab, config))
    job = enqueue(
        lab, {'experimentId': source['id'], 'nIters': 1}, 'feature-importances'
    )

    def forbidden(*args, **kwargs):
        raise AssertionError('Saved analysis must not fit, read datasets or split')

    monkeypatch.setattr(PipelineEstimator, 'fit', forbidden)
    monkeypatch.setattr('studio.importance.splits', forbidden)
    monkeypatch.setattr('studio.native_lab.FixedProtocol.split', forbidden)
    monkeypatch.setattr('studio.importance.read_dataset', forbidden)
    outcome = result(job)
    assert outcome['status'] == 'completed', outcome['error']
    assert outcome['analysisMode'] == 'saved-folds'
    history = client.get(
        f'/api/v1/laboratories/{lab["id"]}/feature-importances',
        params={'experimentId': source['id']},
    ).json()
    assert [item['id'] for item in history] == [job['id']]


@pytest.mark.parametrize('transform', [None, 'Log1pTarget'])
def test_original_fold_predictions_generated_features_and_immutable_files(
    monkeypatch, transform
):
    import numpy as np
    import polars as pl
    from importance_test import snapshot
    from studio.db import DATA_DIR
    from studio.importance_pipeline import FittedPredictor
    from studio.validation import ROW_ID

    _, _, lab, config = setup_lab()
    config.update(
        targetTransform=transform,
        earlyStopping=True,
        earlyStoppingRounds=2,
        features=['x', 'x_sq'],
        steps=[
            {
                'id': 'square',
                'transformer': 'PowerFeatures',
                'parameters': {'features': ['x'], 'suffix': '_sq'},
            },
            {
                'id': 'scale',
                'transformer': 'StandardScaler',
                'parameters': {'features': ['x', 'x_sq']},
            },
        ],
    )
    source = result(enqueue(lab, config))
    assert source['status'] == 'completed', source['error']
    directory = DATA_DIR / 'artifacts' / lab['id']
    files = snapshot(directory)
    predictions = pl.read_parquet(directory / source['id'] / 'predictions.parquet')
    observed = []
    original_predict = FittedPredictor.predict

    def capture(self, df):
        values = original_predict(self, df)
        observed.append(
            (len(self.estimator.folds), df.collect()[ROW_ID].to_list(), values)
        )
        return values

    job = enqueue(
        lab, {'experimentId': source['id'], 'nIters': 1}, 'feature-importances'
    )

    def forbidden(*args, **kwargs):
        raise AssertionError('No fitting is permitted')

    import joblib

    artifact = joblib.load(directory / source['id'] / 'fold-1.joblib')
    for transformer in artifact['steps']:
        monkeypatch.setattr(type(transformer), 'fit', forbidden)
    monkeypatch.setattr(type(artifact['model']), 'fit', forbidden)
    monkeypatch.setattr(PipelineEstimator, 'fit', forbidden)
    monkeypatch.setattr('studio.training.fit_model', forbidden)
    monkeypatch.setattr('studio.target.fit_predictor', forbidden)
    monkeypatch.setattr('studio.importance.splits', forbidden)
    monkeypatch.setattr('studio.native_lab.FixedProtocol.split', forbidden)
    monkeypatch.setattr(FittedPredictor, 'predict', capture)
    outcome = result(job)
    assert outcome['status'] == 'completed', outcome['error']
    for fold, ids, values in observed[::3]:
        saved = predictions.filter(pl.col('fold_number') == fold)
        by_id = dict(
            zip(saved[ROW_ID].to_list(), saved['preds'].to_list(), strict=True)
        )
        np.testing.assert_allclose(values, [by_id[row] for row in ids])
    assert {fold for fold, _, _ in observed} == {1, 2}
    assert snapshot(directory) == files


@pytest.mark.parametrize(
    'damage', ['missing', 'corrupt', 'configuration', 'count', 'checkpoint', 'identity']
)
def test_incompatible_artifacts_fail_without_fallback(monkeypatch, damage):
    import joblib
    from studio.db import DATA_DIR, Record, session, update

    _, _, lab, config = setup_lab()
    source = result(enqueue(lab, config))
    path = DATA_DIR / 'artifacts' / lab['id'] / source['id'] / 'fold-2.joblib'
    if damage == 'missing':
        path.unlink()
    elif damage == 'corrupt':
        path.write_bytes(b'invalid artifact')
    elif damage == 'configuration':
        artifact = joblib.load(path)
        artifact['configuration']['features'] = ['z']
        joblib.dump(artifact, path)
    else:
        with session() as db:
            if damage == 'checkpoint':
                update(db.get(Record, lab['id']), checkpoint='missing')
            elif damage == 'identity':
                update(db.get(Record, source['id']), nativeExperimentId=999)
            else:
                update(
                    db.get(Record, source['id']),
                    result={**source['result'], 'folds': []},
                )

    def forbidden(*args, **kwargs):
        raise AssertionError('Unexpected fallback training')

    monkeypatch.setattr(PipelineEstimator, 'fit', forbidden)
    failed = result(enqueue(lab, {'experimentId': source['id']}, 'feature-importances'))
    assert failed['status'] == 'failed'
    assert failed['result'] is None
    assert 'fallback' not in failed['error']
    assert any(word in failed['error'].lower() for word in ['fold', 'checkpoint'])


@pytest.mark.parametrize('transform', [None, 'Log1pTarget'])
def test_legacy_artifacts_require_predictor_for_target_inversion(transform):
    import joblib
    from studio.db import DATA_DIR

    _, _, lab, config = setup_lab()
    config['targetTransform'] = transform
    source = result(enqueue(lab, config))
    directory = DATA_DIR / 'artifacts' / lab['id'] / source['id']
    for path in directory.glob('fold-*.joblib'):
        artifact = joblib.load(path)
        artifact.pop('predictor')
        joblib.dump(artifact, path)
    outcome = result(
        enqueue(lab, {'experimentId': source['id']}, 'feature-importances')
    )
    assert outcome['status'] == ('failed' if transform else 'completed')
    if transform:
        assert 'target transformation' in outcome['error']


def test_unmarked_queued_job_keeps_historical_behavior(monkeypatch):
    from studio.db import Record, session

    _, _, lab, config = setup_lab()
    source = result(enqueue(lab, config))
    job = enqueue(
        lab, {'experimentId': source['id'], 'nIters': 1}, 'feature-importances'
    )
    with session() as db:
        record = db.get(Record, job['id'])
        record.data = {k: v for k, v in record.data.items() if k != 'analysisMode'}
    calls = []
    fit = PipelineEstimator.fit

    def capture(self, df):
        calls.append(True)
        return fit(self, df)

    monkeypatch.setattr(PipelineEstimator, 'fit', capture)
    assert result(job)['status'] == 'completed'
    assert len(calls) == 2


@pytest.mark.parametrize('kind', ['feature-importances', 'feature-selections'])
def test_history_filter_separates_sources(kind):
    _, _, lab, config = setup_lab()
    sources = [result(enqueue(lab, config)), result(enqueue(lab, config))]
    jobs = [enqueue(lab, {'experimentId': source['id']}, kind) for source in sources]
    for source, job in zip(sources, jobs, strict=True):
        history = client.get(
            f'/api/v1/laboratories/{lab["id"]}/{kind}',
            params={'experimentId': source['id']},
        ).json()
        assert [entry['id'] for entry in history] == [job['id']]
    assert len(client.get(f'/api/v1/laboratories/{lab["id"]}/{kind}').json()) == 2
