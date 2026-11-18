"""Pinned inference preserves source frames and uses only successful fitted artifacts."""

from copy import deepcopy

import joblib
import numpy as np
import polars as pl
import pytest
from etl_workspace_test import client, created, finish, submit
from etl_workspace_test import workspace as workspace
from polars.testing import assert_frame_equal
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, session
from studio.etl_execution import execute
from studio.etl_graph import compile_graph
from studio.pipelines.inference import infer, selection
from studio.records import require
from studio.worker import process_one
from trained_pipelines_test import definition, training_data


def trained(body_change=None):
    project, dataset, version = training_data()
    body = definition(dataset)
    if body_change:
        body_change(body, version)
    response = client.post(
        f'/api/v1/projects/{project}/pipelines', json={**body, 'launch': True}
    )
    assert response.status_code == 201, response.text
    pipeline = response.json()
    assert process_one()
    with session() as db:
        selected = selection(db, project, pipeline['id'])
    return project, dataset, pipeline, selected, version


def inference_etl(project, dataset, pipeline):
    return created(
        f'/projects/{project}/etls',
        {
            'name': 'Inference ETL',
            'definition': {
                'version': 2,
                'nodes': [
                    {
                        'id': 'source',
                        'operation': 'extract',
                        'parameters': {'datasetId': dataset},
                    },
                    {
                        'id': 'predict',
                        'operation': 'pipeline',
                        'parameters': {
                            'pipelineId': pipeline,
                            'predictionColumn': 'prediction',
                        },
                    },
                ],
                'edges': [{'id': 'edge', 'source': 'source', 'target': 'predict'}],
                'output': 'predict',
            },
        },
    )


def test_inference_without_target_preserves_input_and_never_fits(monkeypatch):
    def generated(body, _):
        body['configuration'].update(
            steps=[
                {
                    'id': 'square',
                    'transformer': 'PowerFeatures',
                    'parameters': {'features': ['feature'], 'suffix': '_sq'},
                }
            ],
            features=['feature_sq'],
        )

    _, _, _, selected, _ = trained(generated)
    original = pl.DataFrame(
        {'extra': ['b', None, 'a'], 'feature': [3, 1, 2]},
        schema={'extra': pl.String, 'feature': pl.Int32},
    )

    def no_fit(*_):
        raise AssertionError('Inference must never fit')

    monkeypatch.setattr('studio.estimator.PipelineEstimator.fit', no_fit)
    artifact = joblib.load(DATA_DIR / selected['artifact'])
    monkeypatch.setattr(type(artifact['estimator'].transformers[0]), 'fit', no_fit)
    result = infer(
        original.lazy(), {'predictionColumn': 'estimate'}, selected
    ).collect()
    assert_frame_equal(result.select(original.columns), original)
    assert result.columns == ['extra', 'feature', 'estimate']
    assert result.schema['estimate'] == pl.Float64
    expected = artifact['estimator'].predict(
        original.with_row_index('__studio_row_id__').lazy()
    )
    np.testing.assert_allclose(result['estimate'], expected)
    empty = infer(
        original.clear().lazy(), {'predictionColumn': 'estimate'}, selected
    ).collect()
    assert empty.schema == result.schema and empty.height == 0
    with pytest.raises(Exception, match='feature'):
        infer(
            original.drop('feature').lazy(), {'predictionColumn': 'estimate'}, selected
        )


@pytest.mark.parametrize(
    'name', ['', '  ', '__studio_row_id__', '__studio_other', 'feature']
)
def test_prediction_names_reject_empty_reserved_and_collisions(name):
    with pytest.raises(ValueError, match='predictionColumn'):
        infer(pl.DataFrame({'feature': [1]}).lazy(), {'predictionColumn': name}, None)


@pytest.mark.parametrize('binary', [False, True])
def test_target_inversion_and_positive_class_probability(binary):
    def configure(body, version):
        if binary:
            frame = pl.DataFrame(
                {'value': ['no', 'yes', 'no', 'yes'], 'feature': [1, 2, 1, 2]}
            )
            frame.write_parquet(dataset_path(version))
            body['problem'] = 'binary'
            body['configuration']['modelAlgorithm'] = 'LogisticRegression'
        else:
            body['configuration']['targetTransform'] = 'Log1pTarget'

    _, _, pipeline, selected, version = trained(configure)
    original = pl.read_parquet(dataset_path(version)).drop('value')
    result = infer(
        original.lazy(), {'predictionColumn': 'prediction'}, selected
    ).collect()
    artifact = joblib.load(DATA_DIR / selected['artifact'])
    expected = artifact['estimator'].predict(
        original.with_row_index('__studio_row_id__').lazy()
    )
    np.testing.assert_allclose(result['prediction'], expected)
    if binary:
        assert selected['classes'] == ['no', 'yes']
        assert result['prediction'].is_between(0, 1).all()
        assert result['prediction'][0] < result['prediction'][1]
        assert (
            client.get(f'/api/v1/pipelines/{pipeline["id"]}').json()['inference'][
                'positiveClass'
            ]
            == 'yes'
        )
    else:
        assert result['prediction'][0] > 1


def test_jobs_pin_training_despite_retraining_and_definition_changes(monkeypatch):
    project, dataset, pipeline, selected, _ = trained()
    etl = inference_etl(project, dataset, pipeline['id'])
    preview = submit(etl, 'previews', 'predict')
    assert preview['modelVersions'] == {'predict': selected['runId']}
    assert 'models' not in preview
    body = definition(dataset)
    body['configuration']['targetTransform'] = 'Log1pTarget'
    response = client.put(
        f'/api/v1/pipelines/{pipeline["id"]}',
        json={**body, 'revision': 1, 'launch': True},
    )
    assert response.status_code == 200, response.text
    assert process_one()
    with session() as db:
        assert selection(db, project, pipeline['id'])['runId'] != selected['runId']
    result = finish(preview)
    assert result['status'] == 'completed', result
    np.testing.assert_allclose(
        [r['prediction'] for r in result['result']['rows']], [2, 4, 6, 8]
    )
    monkeypatch.setattr('studio.etl_api.controlled_execute', execute)
    monkeypatch.setattr(
        'studio.pipelines.inference.infer',
        lambda *_: pytest.fail('Schema analysis must not predict'),
    )
    schemas = client.post(f'/api/v1/etls/{etl["id"]}/schemas', json=etl['definition'])
    assert schemas.status_code == 200, schemas.text
    assert schemas.json()['nodes']['predict']['output'][-1] == {
        'name': 'prediction',
        'type': 'Float64',
    }


def test_missing_artifact_and_foreign_pipeline_are_rejected():
    project, dataset, pipeline, selected, _ = trained()
    etl = inference_etl(project, dataset, pipeline['id'])
    other = created('/projects', {'name': 'Other project'})
    foreign = client.post(
        f'/api/v1/projects/{other["id"]}/etls',
        json={
            'name': 'Foreign',
            'definition': {'nodes': [etl['definition']['nodes'][1]]},
        },
    )
    assert foreign.status_code == 422
    invalid = {**selected, 'targetVariable': 'another_target'}
    with pytest.raises(ValueError, match='targetVariable'):
        infer(
            pl.DataFrame({'feature': [1]}).lazy(),
            {'predictionColumn': 'prediction'},
            invalid,
        )
    invalid = {**selected, 'libraries': {'polars': '0.invalid'}}
    with pytest.raises(ValueError, match='incompatible'):
        infer(
            pl.DataFrame({'feature': [1]}).lazy(),
            {'predictionColumn': 'prediction'},
            invalid,
        )
    (DATA_DIR / selected['artifact']).unlink()
    with pytest.raises(ValueError, match='artifact is missing'):
        infer(
            pl.DataFrame({'feature': [1]}).lazy(),
            {'predictionColumn': 'prediction'},
            selected,
        )
    response = client.post(
        f'/api/v1/etls/{etl["id"]}/previews',
        json={
            'etl': {k: etl[k] for k in ('name', 'description', 'definition')},
            'nodeId': 'predict',
        },
    )
    assert response.status_code == 422 and 'artifact' in response.text


def test_pipeline_deletion_protects_saved_references_and_active_model_jobs():
    project, dataset, pipeline, selected, _ = trained()
    etl = inference_etl(project, dataset, pipeline['id'])
    assert client.delete(f'/api/v1/pipelines/{pipeline["id"]}').status_code == 409
    preview = submit(etl, 'previews', 'predict')
    clean = deepcopy(etl)
    clean['definition']['nodes'] = clean['definition']['nodes'][:1]
    clean['definition']['edges'] = []
    clean['definition']['output'] = 'source'
    assert (
        client.put(
            f'/api/v1/etls/{etl["id"]}',
            json={k: clean[k] for k in ('name', 'description', 'definition')},
        ).status_code
        == 200
    )
    assert client.delete(f'/api/v1/pipelines/{pipeline["id"]}').status_code == 409
    assert (DATA_DIR / selected['artifact']).is_file()
    assert finish(preview)['status'] == 'completed'
    assert client.delete(f'/api/v1/records/{project}').status_code == 204


def test_mixed_custom_graph_copies_only_selected_readonly_artifact(
    tmp_path, monkeypatch
):
    import json

    from studio.etl_isolation import prepare_request

    project, dataset, pipeline, selected, _ = trained()
    etl = inference_etl(project, dataset, pipeline['id'])
    etl['definition']['nodes'].append(
        {
            'id': 'custom',
            'operation': 'custom_function',
            'parameters': {
                'code': 'def main(frame):\n    return frame',
                'inputs': [{'edgeId': 'custom-edge', 'argument': 'frame'}],
            },
        }
    )
    etl['definition']['edges'].append(
        {'id': 'custom-edge', 'source': 'predict', 'target': 'custom', 'port': 'input'}
    )
    etl['definition']['output'] = 'custom'
    queued = submit(etl)
    with session() as db:
        job = deepcopy(require(db, queued['id']).data)
    directory = tmp_path / 'request'
    prepare_request(job, 'etl-run', directory, 300)
    payload = json.loads((directory / 'inputs/request.json').read_text())
    artifacts = list((directory / 'inputs').glob('*.joblib'))
    assert len(artifacts) == 1 and artifacts[0].stat().st_mode & 0o222 == 0
    assert payload['models']['predict']['runId'] == selected['runId']
    monkeypatch.setenv('STUDIO_ETL_ISOLATED', '1')
    frame, _ = compile_graph(etl['definition'], job['datasets'], models=job['models'])
    np.testing.assert_allclose(frame.collect()['prediction'], [2, 4, 6, 8])


def test_downstream_preview_slice_cannot_change_prediction_context(
    monkeypatch, tmp_path
):
    class ContextPredictor:
        def predict(self, frame):
            full = frame.collect()
            return np.repeat(full['feature'].mean(), full.height)

    source = DATA_DIR / 'context-input.parquet'
    pl.DataFrame({'feature': list(range(20))}).write_parquet(source)
    monkeypatch.setattr(
        'studio.pipelines.inference.load_artifact',
        lambda _: {'estimator': ContextPredictor()},
    )
    definition = {
        'nodes': [
            {
                'id': 'source',
                'operation': 'extract',
                'parameters': {'datasetId': 'dataset'},
            },
            {
                'id': 'model',
                'operation': 'pipeline',
                'parameters': {'predictionColumn': 'prediction'},
            },
        ],
        'edges': [
            {'id': 'edge', 'source': 'source', 'target': 'model', 'port': 'input'}
        ],
        'output': 'model',
    }
    frame, _ = compile_graph(definition, {'source': {'path': str(source)}})
    assert frame.limit(5).collect()['prediction'].to_list() == [9.5] * 5
