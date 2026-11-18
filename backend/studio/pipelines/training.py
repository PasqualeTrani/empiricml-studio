"""Full-snapshot fits using fresh Studio adapters, without evaluation folds."""

import os
from importlib.metadata import version

import joblib
from studio.context import FoldContext
from studio.db import DATA_DIR
from studio.estimator import PipelineEstimator
from studio.pipeline import BlockedStep, schema, transform_partitions
from studio.serialization import json_safe
from studio.training import encode_target, read_dataset


def validate_frame(dataset, values):
    frame = read_dataset(dataset)
    target = values['targetVariable']
    if not frame.height or target not in frame.columns:
        raise ValueError('Training data must contain rows and the selected target')
    column = frame[target]
    if column.null_count() or (
        column.dtype.is_float() and not column.is_finite().all()
    ):
        raise ValueError('Target must be nonmissing and finite')
    if values['problem'] == 'binary' and column.n_unique() != 2:
        raise ValueError('Binary targets require exactly two classes')
    if values['problem'] == 'regression' and not column.dtype.is_numeric():
        raise ValueError('Regression requires a numeric target')
    return encode_target(frame, values)


def train(dataset, run):
    frame, classes = validate_frame(dataset, run)
    directory = DATA_DIR / 'pipelines' / run['pipelineId'] / run['id']
    directory.mkdir(parents=True, exist_ok=True)
    estimator = PipelineEstimator(run['configuration'], run, directory)
    estimator.fit(frame.lazy())
    libraries = {
        name: version(name)
        for name in (
            'empiricml',
            'polars',
            'scikit-learn',
            'joblib',
            'xgboost',
            'lightgbm',
            'catboost',
        )
    }
    artifact = directory / 'model.joblib'
    temporary = directory / 'model.partial'
    joblib.dump(
        {
            'estimator': estimator,
            'configuration': run['configuration'],
            'classes': classes,
            'snapshotId': dataset['id'],
            'libraries': libraries,
        },
        temporary,
    )
    with temporary.open('rb') as stream:
        os.fsync(stream.fileno())
    temporary.replace(artifact)
    return {
        'artifact': str(artifact.relative_to(DATA_DIR)),
        'classes': json_safe(classes),
        'libraries': libraries,
        'trainingRows': frame.height,
    }


def preview(dataset, values):
    frame, _ = validate_frame(dataset, values)
    config = values['configuration']
    blocked = None
    try:
        frame, _, reports, _ = transform_partitions(
            frame, [], FoldContext(config, values, 1)
        )
    except BlockedStep as error:
        frame, reports = error.frame, error.reports
        blocked = {'stepId': error.step_id, 'message': str(error)}
    return {
        'steps': reports,
        'columns': schema(frame),
        'blockedStep': blocked,
        'invalidFeatures': [f for f in config['features'] if f not in frame.columns],
    }
