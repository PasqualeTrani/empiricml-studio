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
    [
        'KFold',
        'StratifiedKFold',
        'GroupKFold',
        'LeaveOneGroupOut',
        'TrainTestSplit',
        'TimeSeriesSplit',
    ],
)
def test_native_protocols_and_internal_early_stopping(method):
    data, lab = frame(), protocol(method)
    folds = splits(data, lab)
    assert len(folds) == (
        10
        if method == 'LeaveOneGroupOut'
        else 1
        if method in {'TimeSeriesSplit', 'TrainTestSplit'}
        else 2
    )
    training = data[folds[0][0].tolist()]
    fit, validation = inner_split(training, lab, PipelineInput().model_dump())
    assert not set(fit[ROW_ID]) & set(validation[ROW_ID])
    if method in {'GroupKFold', 'LeaveOneGroupOut'}:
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


def test_native_estimator_recreates_models_and_splits_before_transformers(
    tmp_path, monkeypatch
):
    from studio.estimator import PipelineEstimator
    from studio.training import create_model
    from studio.validation import ROW_ID

    data = frame()
    lab = protocol('KFold')
    config = PipelineInput(
        features=['x_scaled'],
        earlyStopping=True,
        hyperparameters={'n_estimators': 3},
        steps=[
            {
                'id': 'scale',
                'transformer': 'StandardScaler',
                'parameters': {'features': ['x'], 'suffix': '_scaled'},
            }
        ],
    ).model_dump()
    models, fit_rows = [], []
    original = transform_partitions

    def capture_model(config, lab):
        model = create_model(config, lab)
        models.append(model)
        return model

    def capture_transform(train, others, context):
        fit_rows.append(set(train[ROW_ID]))
        assert not set(train[ROW_ID]) & set(others[0][ROW_ID])
        return original(train, others, context)

    monkeypatch.setattr('studio.estimator.create_model', capture_model)
    monkeypatch.setattr('studio.estimator.transform_partitions', capture_transform)
    estimator = PipelineEstimator(config, lab, tmp_path)
    estimator.fit(data[:20].lazy())
    first_transformer = estimator.transformers[0]
    estimator.predict(data[20:].lazy())
    estimator.fit(data[20:].lazy())
    assert models[0] is not models[1]
    assert first_transformer is not estimator.transformers[0]
    assert len(fit_rows[0]) < 20 and not fit_rows[0] & fit_rows[1]


def test_preview_learns_data_dependent_columns_from_training_only(monkeypatch):
    from studio.training import preview

    data = pl.DataFrame(
        {'category': ['a', 'b', 'held out'], 'y': [1, 2, 3]}
    ).with_row_index(ROW_ID)
    monkeypatch.setattr('studio.training.read_dataset', lambda _: data)
    monkeypatch.setattr(
        'studio.training.splits', lambda *_: [(np.array([0, 1]), np.array([2]))]
    )
    lab = {**protocol('KFold'), 'problem': 'regression'}
    config = PipelineInput(
        steps=[
            {
                'id': 'encode',
                'transformer': 'DummyEncoder',
                'parameters': {'features': ['category']},
            },
            {
                'id': 'power',
                'transformer': 'PowerFeatures',
                'parameters': {'features': ['category_dummy_a'], 'suffix': '_squared'},
            },
        ]
    ).model_dump()
    result = preview({}, lab, config)
    assert result['blockedStep'] is None
    assert 'category_dummy_a_squared' in {
        column['name'] for column in result['columns']
    }
    assert 'category_dummy_held out' not in {
        column['name'] for column in result['columns']
    }


def time_protocol():
    return LaboratoryInput(
        name='Chronological validation',
        datasetId='dataset',
        targetVariable='y',
        problem='regression',
        validationMethod='TimeSeriesSplit',
        dateColumn='date',
        windows=[('2020-01-08', '2020-01-10', '2020-01-10', '2020-01-12')],
        metrics=['RMSE'],
    ).model_dump()


@pytest.mark.parametrize('dtype', ['string', 'date', 'datetime'])
def test_chronologically_valid_native_date_columns_are_accepted(dtype):
    dates = pl.Series('date', ['2020-1-8', '2020-1-9', '2020-1-10', '2020-1-11'])
    if dtype != 'string':
        dates = dates.str.to_datetime()
        if dtype == 'date':
            dates = dates.cast(pl.Date)
    frame = pl.DataFrame({'date': dates, 'y': range(4)}).with_row_index(ROW_ID)
    train, validation = splits(frame, time_protocol())[0]
    assert train.tolist() == [0, 1]
    assert validation.tolist() == [2, 3]


def test_internal_time_split_never_trains_on_future_string_dates():
    frame = pl.DataFrame(
        {
            'date': [f'2020-1-{day}' for day in range(1, 11)],
            'y': range(10),
        }
    ).with_row_index(ROW_ID)
    train, validation = inner_split(
        frame, time_protocol(), PipelineInput().model_dump()
    )
    train_dates = train['date'].str.to_datetime()
    validation_dates = validation['date'].str.to_datetime()
    assert train_dates.max() < validation_dates.min(), (
        f'Training {train["date"].to_list()} leaks beyond validation {validation["date"].to_list()}'
    )
    assert validation[ROW_ID].to_list() == [8, 9]


@pytest.mark.parametrize('dtype', [pl.String, pl.Date, pl.Datetime])
def test_time_boundary_keeps_equal_timestamps_and_original_rows(dtype):
    dates = pl.Series('date', ['2020-1-10', '2020-1-8', '2020-1-9', '2020-1-10'])
    if dtype != pl.String:
        dates = dates.str.to_datetime().cast(dtype)
    data = pl.DataFrame({'date': dates, 'y': range(4)}).with_row_index(ROW_ID)
    original = data.clone()
    train, valid = inner_split(data, time_protocol(), PipelineInput().model_dump())
    assert train.equals(original[[1, 2]])
    assert valid.equals(original[[0, 3]])
    assert data.equals(original)


@pytest.mark.parametrize('operation', ['outer', 'inner'])
def test_invalid_time_strings_report_validation_error(operation):
    data = pl.DataFrame({'date': ['2020-1-8', 'invalid'], 'y': [0, 1]}).with_row_index(
        ROW_ID
    )
    with pytest.raises(ValueError, match='Invalid validation protocol'):
        if operation == 'outer':
            splits(data, time_protocol())
        else:
            inner_split(data, time_protocol(), PipelineInput().model_dump())


def test_equal_time_boundary_cannot_leave_empty_training_partition():
    data = pl.DataFrame({'date': ['2020-1-8'] * 4, 'y': range(4)}).with_row_index(
        ROW_ID
    )
    with pytest.raises(ValueError, match='Internal early stopping partition is empty'):
        inner_split(data, time_protocol(), PipelineInput().model_dump())
