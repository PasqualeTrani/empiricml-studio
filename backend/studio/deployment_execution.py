"""Fit frozen configurations once and apply fitted pipelines to ordered batches."""

import os
import shutil
from uuid import uuid4

import joblib
import polars as pl
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, Record, insert_record, now, session, update
from studio.estimator import PipelineEstimator
from studio.etl_execution import materialize_output
from studio.experiments import runtime_versions
from studio.pipeline import check_model_features
from studio.records import require
from studio.serialization import json_safe
from studio.training import encode_target, read_dataset
from studio.validation import ROW_ID


def fit_deployment(job):
    deployment = job['configuration']
    config, lab = deployment['configuration'], deployment['laboratory']
    data = next(iter(job['datasets'].values()))
    raw = read_dataset(data)
    if not raw.height:
        raise ValueError('Cannot train on an empty dataset')
    frame, classes = encode_target(raw, lab)
    if json_safe(classes) != deployment['classes']:
        raise ValueError('Training classes differ from the original experiment')
    identifier = job.get('modelVersionId') or uuid4().hex
    directory = DATA_DIR / 'deployments' / deployment['id'] / 'models' / identifier
    directory.mkdir(parents=True)
    estimator = PipelineEstimator(config, lab, directory)
    estimator.fit(frame.lazy())
    path = directory / 'pipeline.joblib'
    temporary = path.with_suffix('.partial')
    artifact = {
        'estimator': estimator,
        'classes': classes,
        'targetType': raw.schema[lab['targetVariable']],
        'inputSchema': {
            name: dtype
            for name, dtype in raw.schema.items()
            if name not in {ROW_ID, lab['targetVariable']}
        },
    }
    joblib.dump(artifact, temporary)
    with temporary.open('rb') as handle:
        os.fsync(handle.fileno())
    temporary.replace(path)
    descriptor = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
    return {
        'id': identifier,
        'deploymentId': deployment['id'],
        'path': str(path.relative_to(DATA_DIR)),
        'inputVersions': job['inputVersions'],
        'configuration': config,
        'classes': json_safe(classes),
        'versions': runtime_versions(),
        'resolvedParameters': estimator.folds[0]['effectiveParameters'],
        'positiveClass': json_safe(classes[1]) if classes else None,
        'runId': job['id'],
    }


def predict_batch(artifact, raw):
    estimator = artifact['estimator']
    config, lab = estimator.config, estimator.lab
    if {'prediction', 'probability', ROW_ID} & set(raw.columns):
        raise ValueError('Input contains reserved prediction column names')
    required = set(config['features']) & set(artifact['inputSchema'])
    for step in config['steps']:
        params = step['parameters']
        required.update(params.get('features', []))
        required.update(
            value for pair in params.get('feature_pairs', []) for value in pair
        )
    missing = (required & set(artifact['inputSchema'])) - set(raw.columns)
    if missing:
        raise ValueError(f'Missing inference columns: {sorted(missing)}')
    if not raw.height:
        result = raw.with_columns(
            pl.Series(
                'prediction',
                [],
                dtype=artifact['targetType']
                if lab['problem'] == 'binary'
                else pl.Float64,
            )
        )
        return (
            result.with_columns(pl.Series('probability', [], dtype=pl.Float64))
            if lab['problem'] == 'binary'
            else result
        )
    frame = raw.with_row_index(ROW_ID)
    for transformer in estimator.transformers:
        transformed = transformer.transform(frame.lazy()).collect()
        if ROW_ID not in transformed or not transformed[ROW_ID].equals(frame[ROW_ID]):
            raise ValueError('Transformer changed row identity or ordering')
        frame = transformed
    check_model_features(frame, config, lab, 1)
    values = estimator.predict_inputs(frame)
    if lab['problem'] == 'binary':
        labels = [
            artifact['classes'][int(value >= config['classificationThreshold'])]
            for value in values
        ]
        return raw.with_columns(
            pl.Series('prediction', labels, dtype=artifact['targetType']),
            pl.Series('probability', values, dtype=pl.Float64),
        )
    return raw.with_columns(pl.Series('prediction', values, dtype=pl.Float64))


def infer_deployment(job):
    with session() as db:
        model = require(db, job['modelId'], 'model-version').data
    artifact = joblib.load(DATA_DIR / model['path'])
    raw = pl.read_parquet(dataset_path(next(iter(job['datasets'].values()))))
    frame = predict_batch(artifact, raw)
    result = materialize_output(frame.lazy(), job, 'deployment-inference')
    result['provenance'].update(
        deploymentId=job['configuration']['id'], modelId=job['modelId']
    )
    return result


def process_deployment(job, kind):
    try:
        result = (
            fit_deployment(job)
            if kind == 'deployment-training'
            else infer_deployment(job)
        )
        with session() as db:
            if kind == 'deployment-training':
                result = insert_record(
                    db,
                    Record(
                        id=result['id'],
                        kind='model-version',
                        parent_id=job['configuration']['id'],
                        data=json_safe(result),
                    ),
                )
                update(
                    require(db, job['configuration']['id']),
                    activeModelId=result['id'],
                    error=None,
                )
            else:
                result = insert_record(
                    db,
                    Record(
                        id=job['output']['versionId'],
                        kind='dataset',
                        parent_id=job['output']['projectDatasetId'],
                        data=result,
                    ),
                )
                update(
                    require(db, job['output']['projectDatasetId']),
                    currentVersionId=result['id'],
                )
            update(
                require(db, job['id']),
                status='completed',
                result=result,
                finishedAt=now(),
            )
    except Exception as error:
        cleanup_deployment(job, kind)
        with session() as db:
            update(
                require(db, job['id']),
                status='failed',
                error=str(error),
                finishedAt=now(),
            )


def cleanup_deployment(job, kind):
    if kind == 'deployment-training' and job.get('modelVersionId'):
        directory = (
            DATA_DIR
            / 'deployments'
            / job['configuration']['id']
            / 'models'
            / job['modelVersionId']
        )
        shutil.rmtree(directory, ignore_errors=True)
    elif kind == 'deployment-inference':
        from studio.etl_execution import cleanup_output

        cleanup_output(job, kind)
