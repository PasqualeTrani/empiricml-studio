"""Immutable native CV protocols and leakage-safe internal partitions."""

import numpy as np
import polars as pl
from empml import cv
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from studio.row_identity import ROW_ID

PARAMETERS = {
    'KFold': {'n_splits': 'cvFolds', 'random_state': 'randomSeed'},
    'StratifiedKFold': {
        'n_splits': 'cvFolds',
        'random_state': 'randomSeed',
        'target_col': 'targetVariable',
    },
    'GroupKFold': {
        'n_splits': 'cvFolds',
        'random_state': 'randomSeed',
        'group_col': 'groupColumn',
    },
    'LeaveOneGroupOut': {'group_col': 'groupColumn'},
    'TimeSeriesSplit': {'date_col': 'dateColumn', 'windows': 'windows'},
    'TrainTestSplit': {'test_size': 'testSize', 'random_state': 'randomSeed'},
}
VALIDATION_CATALOG = [
    {
        'name': name,
        'parameters': list(parameters.values()),
        'problems': ['binary']
        if name == 'StratifiedKFold'
        else ['regression', 'binary'],
    }
    for name, parameters in PARAMETERS.items()
]


def supported_protocol(lab):
    from studio.metrics import CLASSIFICATION, REGRESSION

    allowed = REGRESSION if lab['problem'] == 'regression' else CLASSIFICATION
    if lab['validationMethod'] not in PARAMETERS or not set(lab['metrics']) <= allowed:
        raise ValueError(
            'Saved protocol is no longer supported. Create a laboratory with native metrics and validation methods.'
        )


def splits(frame, lab):
    supported_protocol(lab)
    method = lab['validationMethod']
    arguments = {key: lab[value] for key, value in PARAMETERS[method].items()}
    result = native_splits(getattr(cv, method)(**arguments), frame)
    validate_splits(frame, lab, result)
    return result


def validate_splits(frame, lab, result):
    if not result:
        raise ValueError('Validation requires at least one partition')
    for fold, (train, valid) in enumerate(result, 1):
        if not len(train) or not len(valid) or set(train) & set(valid):
            raise ValueError(f'Fold {fold}: empty or overlapping partitions')
        if lab['validationMethod'] == 'TimeSeriesSplit':
            dates = temporal_values(frame, lab)
            if dates[train.tolist()].max() >= dates[valid.tolist()].min():
                raise ValueError(f'Fold {fold}: time validation must follow training')
        validate_binary_partitions(frame, lab, (train, valid), fold)


def validate_binary_partitions(frame, lab, partitions, fold):
    if lab['problem'] != 'binary':
        return
    for indices in partitions:
        if frame[indices.tolist()][lab['targetVariable']].n_unique() != 2:
            raise ValueError(f'Fold {fold}: both classes must occur in each partition')


def inner_split(frame, lab, config):
    indices = np.arange(frame.height)
    fraction = config['validationFraction']
    if lab['validationMethod'] == 'TimeSeriesSplit':
        dates = temporal_values(frame, lab)
        count = max(1, int(frame.height * fraction))
        boundary = dates.sort()[-count]
        before = dates < boundary
        train, valid = indices[before.to_numpy()], indices[(~before).to_numpy()]
    elif lab['validationMethod'] in {'GroupKFold', 'LeaveOneGroupOut'}:
        splitter = GroupShuffleSplit(
            n_splits=1, test_size=fraction, random_state=lab['randomSeed']
        )
        train, valid = next(
            splitter.split(indices, groups=frame[lab['groupColumn']].to_numpy())
        )
    else:
        stratify = (
            frame[lab['targetVariable']].to_numpy()
            if lab['problem'] == 'binary'
            else None
        )
        train, valid = train_test_split(
            indices,
            test_size=fraction,
            random_state=lab['randomSeed'],
            stratify=stratify,
        )
    if not len(train) or not len(valid):
        raise ValueError('Internal early stopping partition is empty')
    return frame[train.tolist()], frame[valid.tolist()]


def temporal_values(frame, lab):
    dates = frame[lab['dateColumn']]
    # Match EmpiricML's parsing without changing dataset values or row order.
    try:
        return dates.str.to_datetime() if dates.dtype == pl.String else dates
    except pl.exceptions.PolarsError as error:
        raise ValueError(f'Invalid validation protocol: {error}') from error


def native_splits(generator, frame):
    try:
        return generator.split(frame.lazy(), ROW_ID)
    except (TypeError, pl.exceptions.PolarsError) as error:
        raise ValueError(f'Invalid validation protocol: {error}') from error
