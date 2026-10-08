import inspect

import numpy as np
import polars as pl
import pytest
from empml import cv, metrics
from empml.base import CVGenerator, Metric
from studio.api import catalogs
from studio.metrics import CLASS_METRICS, score
from studio.schemas import LaboratoryInput
from studio.serialization import json_safe
from studio.validation import ROW_ID, splits
from validation_test import frame, protocol


def public_classes(module, base):
    return {
        name
        for name, cls in vars(module).items()
        if inspect.isclass(cls)
        and issubclass(cls, base)
        and cls.__module__ == module.__name__
    }


def test_catalogs_match_native_classes():
    catalog = catalogs()
    assert {m['name'] for m in catalog['metrics']} == public_classes(metrics, Metric)
    assert {m['name'] for m in catalog['validationMethods']} == public_classes(
        cv, CVGenerator
    )


@pytest.mark.parametrize('name', sorted(public_classes(metrics, Metric)))
def test_metrics_match_native(name):
    truth = (
        [0, 1, 1, 0]
        if name not in {'MSE', 'RMSE', 'MAE', 'MSLE', 'RMSLE', 'MAPE', 'WMAE'}
        else [1, 2, 3, 4]
    )
    prediction = [0.1, 0.65, 0.9, 0.8]
    routed = (
        [int(p >= 0.7) for p in prediction] if name in CLASS_METRICS else prediction
    )
    expected = getattr(metrics, name)().compute_metric(
        pl.DataFrame({'y': truth, 'p': routed}).lazy(), 'y', 'p'
    )
    assert score(name, truth, prediction, 0.7) == pytest.approx(expected)


def test_undefined_metric_preserves_native_nan():
    assert np.isnan(score('Precision', [0, 1], [0.1, 0.2]))
    assert json_safe(score('Precision', [0, 1], [0.1, 0.2])) is None


@pytest.mark.parametrize('method', ['LeaveOneGroupOut', 'TrainTestSplit'])
def test_new_protocols_match_native(method):
    data, lab = frame(), protocol(method)
    generator = (
        cv.LeaveOneGroupOut('group')
        if method == 'LeaveOneGroupOut'
        else cv.TrainTestSplit(0.2, 42)
    )
    actual = splits(data, lab)
    expected = generator.split(data.lazy(), ROW_ID)
    for pair, native_pair in zip(actual, expected, strict=True):
        for indices, native_indices in zip(pair, native_pair, strict=True):
            np.testing.assert_array_equal(indices, native_indices)


@pytest.mark.parametrize('size', [0, 1, -0.1, 1.1])
def test_invalid_test_fraction(size):
    with pytest.raises(ValueError):
        LaboratoryInput(**{**protocol('KFold'), 'testSize': size})


@pytest.mark.parametrize('name', ['R2', 'MCC', 'Brier Score', 'Log-Loss', 'ROC-AUC'])
def test_removed_metrics_are_rejected(name):
    with pytest.raises(ValueError, match='Unsupported native metric'):
        score(name, [0, 1], [0.1, 0.9])


@pytest.mark.parametrize(
    'method', ['KFold', 'StratifiedKFold', 'GroupKFold', 'TimeSeriesSplit']
)
def test_existing_protocols_match_native(method):
    from studio.validation import PARAMETERS

    data, lab = frame(), protocol(method)
    # Native GroupKFold obtains unordered unique groups. Preserve that same native
    # order here so the two calls compare routing, not hash iteration randomness.
    data = data.with_columns(pl.col('group').cast(pl.Int64))
    generator = getattr(cv, method)(
        **{key: lab[value] for key, value in PARAMETERS[method].items()}
    )
    actual, expected = splits(data, lab), generator.split(data.lazy(), ROW_ID)
    if method == 'GroupKFold':
        assert len(actual) == len(expected)
        for train, valid in actual:
            assert not set(data[train.tolist()]['group']) & set(
                data[valid.tolist()]['group']
            )
    else:
        for pair, native_pair in zip(actual, expected, strict=True):
            for indices, native_indices in zip(pair, native_pair, strict=True):
                np.testing.assert_array_equal(indices, native_indices)
