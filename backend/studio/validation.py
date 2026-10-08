"""Immutable native CV protocols and leakage-safe internal partitions."""

import numpy as np
import polars as pl
from empml import cv
from sklearn.model_selection import GroupShuffleSplit, RepeatedKFold, train_test_split

ROW_ID = '__studio_row_id__'


def splits(frame, lab):
    method = lab['validationMethod']
    common = {'n_splits': lab['cvFolds'], 'random_state': lab['randomSeed']}
    if method == 'RepeatedKFold':
        generator = RepeatedKFold(**common, n_repeats=lab['repetitions'])
        result = list(generator.split(np.arange(frame.height)))
    else:
        extras = {
            'StratifiedKFold': {'target_col': lab['targetVariable']},
            'GroupKFold': {'group_col': lab['groupColumn']},
        }
        if method == 'TimeSeriesSplit':
            generator = cv.TimeSeriesSplit(lab['windows'], lab['dateColumn'])
        else:
            generator = getattr(cv, method)(**common, **extras.get(method, {}))
        result = native_splits(generator, frame)
    validate_splits(frame, lab, result)
    return result


def validate_splits(frame, lab, result):
    for fold, (train, valid) in enumerate(result, 1):
        if not len(train) or not len(valid) or set(train) & set(valid):
            raise ValueError(f'Fold {fold}: empty or overlapping partitions')
        if lab['validationMethod'] == 'TimeSeriesSplit':
            dates = frame[lab['dateColumn']]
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
        ordered = frame.sort(lab['dateColumn'])[ROW_ID].to_list()
        count = max(1, int(len(ordered) * fraction))
        boundary = frame.filter(pl.col(ROW_ID).is_in(ordered[-count:]))[
            lab['dateColumn']
        ].min()
        before = frame[lab['dateColumn']] < boundary
        train, valid = indices[before.to_numpy()], indices[(~before).to_numpy()]
    elif lab['validationMethod'] == 'GroupKFold':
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


def native_splits(generator, frame):
    try:
        return generator.split(frame.lazy(), ROW_ID)
    except (TypeError, pl.exceptions.PolarsError) as error:
        raise ValueError(f'Invalid validation protocol: {error}') from error
