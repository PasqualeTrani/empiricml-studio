"""Validate and atomically attach a single immutable external test dataset."""

import polars as pl
from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy import update as sql_update
from studio.dataset_generations import logical_name
from studio.dataset_paths import validate_dataset_project
from studio.db import Record, now
from studio.records import require
from studio.training import read_dataset
from studio.validation import temporal_values


def validate_holdout(train, test, lab):
    validate_columns(train, test)
    validate_target(train, test, lab)
    validate_test_protocol(train, test, lab)


def validate_columns(train, test):
    missing = set(train.columns) - set(test.columns)
    if missing:
        raise ValueError(f'Test dataset is missing training columns: {sorted(missing)}')
    for name, dtype in train.schema.items():
        other = test.schema[name]
        if dtype != other and not (dtype.is_numeric() and other.is_numeric()):
            raise ValueError(
                f'Test column {name}: incompatible type {other}, expected {dtype}'
            )


def validate_target(train, test, lab):
    target = test[lab['targetVariable']]
    if not test.height or target.null_count():
        raise ValueError('Test target must be present and nonmissing')
    if lab['problem'] == 'regression':
        if not target.dtype.is_numeric() or not target.is_finite().all():
            raise ValueError('Test regression target must be numeric and finite')
    elif not set(target.to_list()) <= set(train[lab['targetVariable']].to_list()):
        raise ValueError('Test target contains unknown classes')


def validate_test_protocol(train, test, lab):
    if lab['validationMethod'] in {'GroupKFold', 'LeaveOneGroupOut'}:
        group = lab['groupColumn']
        if test[group].null_count() or set(train[group].to_list()) & set(
            test[group].to_list()
        ):
            raise ValueError(
                'Test groups must be nonmissing and disjoint from training'
            )
    if lab['validationMethod'] == 'TimeSeriesSplit':
        dates = temporal_values(test, lab)
        if dates.null_count() or dates.min() <= temporal_values(train, lab).max():
            raise ValueError('Test dates must strictly follow all training dates')


def test_dataset_values(db, lab, dataset_id):
    if dataset_id == lab['datasetId']:
        raise ValueError('Test dataset must differ from training dataset')
    dataset = require(db, dataset_id, 'dataset').data
    validate_dataset_project(dataset, lab.get('projectId'))
    train = read_dataset(require(db, lab['datasetId'], 'dataset').data)
    validate_holdout(train, read_dataset(dataset), lab)
    return {'testDatasetId': dataset_id, 'testDatasetName': logical_name(db, dataset)}


def attach_test_dataset(db, laboratory_id, dataset_id):
    record = require(db, laboratory_id, 'laboratory')
    current = record.data.get('testDatasetId')
    if current:
        if current != dataset_id:
            raise HTTPException(409, 'Test dataset is immutable once attached')
        return record.data
    values = test_dataset_values(db, record.data, dataset_id)
    statement = (
        sql_update(Record)
        .where(
            Record.id == laboratory_id,
            func.json_extract(Record.data, '$.testDatasetId').is_(None),
        )
        .values(
            data=func.json_set(
                Record.data,
                '$.testDatasetId',
                dataset_id,
                '$.testDatasetName',
                values['testDatasetName'],
                '$.updatedAt',
                now(),
            )
        )
        .execution_options(synchronize_session=False)
    )
    db.execute(statement)
    db.refresh(record)
    if record.data['testDatasetId'] != dataset_id:
        raise HTTPException(409, 'Test dataset is immutable once attached')
    return record.data


def encode_test_target(frame, lab, classes):
    if classes is None:
        return frame
    return frame.with_columns(
        pl.col(lab['targetVariable']).replace_strict(dict(zip(classes, [0, 1])))
    )
