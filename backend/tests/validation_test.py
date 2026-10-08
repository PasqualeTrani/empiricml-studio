import numpy as np
import polars as pl
import pytest
from studio.context import FoldContext
from studio.pipeline import transform_partitions
from studio.schemas import LaboratoryInput, PipelineInput
from studio.validation import ROW_ID, inner_split, splits


def protocol(method):
    return LaboratoryInput(
        name='Validation',
        datasetId='dataset',
        targetVariable='y',
        problem='binary',
        validationMethod=method,
        cvFolds=2,
        groupColumn='group',
        dateColumn='date',
        windows=[('2020-01-01', '2020-01-21', '2020-01-21', '2020-02-10')],
        metrics=['Accuracy'],
    ).model_dump()


def frame():
    return pl.DataFrame(
        {
            'x': list(range(40)),
            'y': [i % 2 for i in range(40)],
            'group': [i // 4 for i in range(40)],
            'date': np.arange('2020-01-01', '2020-02-10', dtype='datetime64[D]'),
        }
    ).with_row_index(ROW_ID)


@pytest.mark.parametrize(
    'method',
    ['KFold', 'StratifiedKFold', 'GroupKFold', 'RepeatedKFold', 'TimeSeriesSplit'],
)
def test_native_protocols_and_internal_early_stopping(method):
    data, lab = frame(), protocol(method)
    folds = splits(data, lab)
    assert len(folds) == (
        4 if method == 'RepeatedKFold' else 1 if method == 'TimeSeriesSplit' else 2
    )
    training = data[folds[0][0].tolist()]
    fit, validation = inner_split(training, lab, PipelineInput().model_dump())
    assert not set(fit[ROW_ID]) & set(validation[ROW_ID])
    if method == 'GroupKFold':
        assert not set(fit['group']) & set(validation['group'])
    if method == 'TimeSeriesSplit':
        assert fit['date'].max() < validation['date'].min()


def test_row_identity_is_verified(monkeypatch):
    class ReorderingTransformer:
        def fit(self, _):
            return self

        def transform(self, data):
            return data.reverse()

    monkeypatch.setattr(
        'studio.pipeline.build_transformer', lambda _: ReorderingTransformer()
    )
    config = PipelineInput(steps=[{'id': 'a', 'transformer': 'Identity'}]).model_dump()
    with pytest.raises(ValueError, match='row identity'):
        transform_partitions(frame(), [], FoldContext(config, protocol('KFold'), 3))


def test_learned_scaler_uses_training_only():
    data = pl.DataFrame({'x': [0.0, 2.0], 'y': [0, 1]}).with_row_index(ROW_ID)
    held_out = pl.DataFrame({'x': [100.0], 'y': [0]}).with_row_index(ROW_ID)
    config = PipelineInput(
        steps=[
            {
                'id': 'a',
                'transformer': 'StandardScaler',
                'parameters': {'features': ['x'], 'suffix': '_scaled'},
            }
        ]
    ).model_dump()
    train, other, _, fitted = transform_partitions(
        data, [held_out], FoldContext(config, protocol('KFold'), 1)
    )
    assert train['x_scaled'].mean() == pytest.approx(0)
    assert other[0]['x_scaled'][0] > 50
    _, _, _, fresh = transform_partitions(
        data, [], FoldContext(config, protocol('KFold'), 1)
    )
    assert fresh[0] is not fitted[0]
