"""Fitted preprocessing and inverse target transforms at batch inference boundaries."""

import numpy as np
import polars as pl
from studio.deployment_execution import predict_batch
from studio.estimator import PipelineEstimator
from studio.schemas import PipelineInput
from studio.validation import ROW_ID
from target_training_test import target_protocol as target_protocol


def test_inference_never_refits_and_inverts_target_without_target_input(
    tmp_path, monkeypatch, target_protocol
):
    config = PipelineInput(
        modelAlgorithm='DecisionTree',
        features=['x'],
        targetTransform='Log1pTarget',
        steps=[
            {
                'id': 'scale',
                'transformer': 'StandardScaler',
                'parameters': {'features': ['x'], 'suffix': ''},
            }
        ],
    ).model_dump()
    raw = pl.DataFrame({'x': [1.0, 2.0, 3.0], 'y': [4, 9, 16]})
    estimator = PipelineEstimator(config, target_protocol, tmp_path).fit(
        raw.with_row_index(ROW_ID).lazy()
    )
    artifact = {
        'estimator': estimator,
        'classes': None,
        'targetType': raw.schema['y'],
        'inputSchema': {'x': pl.Float64},
    }

    def forbidden_fit(*_):
        raise AssertionError('Inference refitted preprocessing')

    monkeypatch.setattr(estimator.transformers[0], 'fit', forbidden_fit)
    output = predict_batch(artifact, raw.drop('y'))
    np.testing.assert_allclose(output['prediction'].to_numpy(), [4, 9, 16])
    assert output['x'].equals(raw['x'])
    assert predict_batch(artifact, raw.drop('y').head(0)).schema == output.schema
