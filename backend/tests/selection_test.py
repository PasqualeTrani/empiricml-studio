"""Selection follows native elimination without dropping preprocessing sources."""

import polars as pl
import pytest
from studio.analyses import derived_configuration, select_features
from studio.db import Record, session, update
from studio.native_lab import WorkspaceLab
from studio.worker import recover
from workspace_test import client, enqueue, result, setup_lab
from workspace_test import empty_workspace as empty_workspace


@pytest.mark.parametrize(
    'values, retained',
    [([0.0, -2.0], []), ([1.0, 2.0], ['x', 'z']), ([float('nan'), None], ['x', 'z'])],
)
def test_native_criterion_before_serialization(monkeypatch, values, retained):
    _, dataset, lab, config = setup_lab()
    config['features'] = ['x', 'z']
    monkeypatch.setattr(
        WorkspaceLab,
        'permutation_feature_importance',
        lambda *args, **kwargs: pl.DataFrame(
            {'x': [values[0]], 'z': [values[1]], 'fold_number': [1]}
        ),
    )
    analysis = select_features(dataset, lab, {'configuration': config, 'nIters': 1})
    assert analysis['retained'] == retained
    assert analysis['draft']['features'] == retained
    assert config['features'] == ['x', 'z']


def test_successive_elimination_preserves_generated_sources(monkeypatch):
    _, dataset, lab, config = setup_lab()
    config.update(
        features=['x', 'z', 'x_sq'],
        steps=[
            {
                'id': 'square',
                'transformer': 'PowerFeatures',
                'parameters': {'features': ['x'], 'suffix': '_sq'},
            }
        ],
    )
    seen = []

    def importance(self, pipeline, features, **kwargs):
        pipeline.fit(self.train)
        seen.append(list(features))
        assert pipeline.estimator.transformers
        return pl.DataFrame(
            {
                **{
                    f: [0.0 if len(features) > 1 and f == features[0] else 1.0]
                    for f in features
                },
                'fold_number': [1],
            }
        )

    monkeypatch.setattr(WorkspaceLab, 'permutation_feature_importance', importance)
    selected = select_features(dataset, lab, {'configuration': config, 'nIters': 1})
    assert seen == [['x', 'z', 'x_sq'], ['z', 'x_sq'], ['x_sq']]
    assert selected['retained'] == ['x_sq']
    assert selected['draft']['steps'] == config['steps']


def test_derived_baseline_recipe_is_validated():
    from studio.baselines import baseline_catalog

    _, _, lab, config = setup_lab()
    preset = baseline_catalog('regression')[0]
    config.update(
        baselinePreset=preset,
        modelAlgorithm=preset['modelAlgorithm'],
        hyperparameters={},
        targetTransform='Log1pTarget',
    )
    draft = derived_configuration(config, ['x'])
    assert 'baselinePreset' not in draft
    assert draft['baselinePresetId'] == preset['id']
    assert draft['targetTransform'] == config['targetTransform']
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/pipelines', json=draft
        ).status_code
        == 201
    )
    draft.pop('editor')
    completed = result(enqueue(lab, draft))
    assert completed['status'] == 'completed', completed['error']
    assert completed['configuration']['baselinePreset'] == preset
    for endpoint, payload in [
        (
            'multi-run-experiments',
            {'parameter': 'fit_intercept', 'values': [True, False]},
        ),
        ('hpo-experiments', {'parameterGrid': {'fit_intercept': [True, False]}}),
    ]:
        assert (
            client.post(
                f'/api/v1/laboratories/{lab["id"]}/{endpoint}',
                json={'configuration': draft, **payload},
            ).status_code
            == 422
        )
    draft['baselinePresetId'] = 'invented'
    assert (
        client.post(
            f'/api/v1/laboratories/{lab["id"]}/experiments', json=draft
        ).status_code
        == 422
    )


@pytest.mark.parametrize('kind', ['feature-selections', 'test-evaluations'])
def test_analysis_restart_failure_and_cascade(kind, monkeypatch):
    from target_holdout_test import upload_test

    project, _, lab, config = setup_lab()
    source = result(enqueue(lab, config))
    test = upload_test()
    client.put(
        f'/api/v1/laboratories/{lab["id"]}/test-dataset', json={'datasetId': test['id']}
    )
    first = enqueue(lab, {'experimentId': source['id']}, kind)
    second = enqueue(lab, {'experimentId': source['id']}, kind)
    for record in [project, lab, source]:
        assert client.delete(f'/api/v1/records/{record["id"]}').status_code == 409
    with session() as db:
        update(db.get(Record, first['id']), status='running')
    recover()
    assert client.get(f'/api/v1/jobs/{first["id"]}').json()['status'] == 'interrupted'
    assert result(second)['status'] == 'completed'
    from studio.estimator import PipelineEstimator

    def fail(*args):
        raise ValueError('Refit failed')

    with monkeypatch.context() as patch:
        if kind == 'feature-selections':
            patch.setattr('studio.feature_selection.saved_importance', fail)
        else:
            patch.setattr(PipelineEstimator, 'fit', fail)
        failed = result(enqueue(lab, {'experimentId': source['id']}, kind))
    assert failed['status'] == 'failed' and failed['result'] is None
    assert result(enqueue(lab, config))['status'] == 'completed'
    assert client.delete(f'/api/v1/records/{source["id"]}').status_code == 204
    assert client.get(f'/api/v1/jobs/{second["id"]}').status_code == 404


def test_selection_matches_native_recursive_method(tmp_path):
    from sklearn.tree import DecisionTreeRegressor
    from studio.native_lab import create_lab
    from studio.training import read_dataset, splits

    _, dataset, lab, config = setup_lab()
    config.update(
        modelAlgorithm='DecisionTree',
        hyperparameters={'random_state': 0},
        features=['x', 'z'],
    )
    frame = read_dataset(dataset)
    native = create_lab(frame, {**lab, 'id': str(tmp_path)}, splits(frame, lab))
    expected = native.recursive_permutation_feature_selection(
        DecisionTreeRegressor(random_state=0), ['x', 'z'], n_iters=1, verbose=False
    )
    selected = select_features(dataset, lab, {'configuration': config, 'nIters': 1})
    assert selected['retained'] == expected
