"""CPU model execution with native defaults and isolated outer evaluation."""

import importlib.metadata
import inspect
import time

import joblib
import numpy as np
import polars as pl
from studio.artifacts import fitted_iterations
from studio.catalog import model_class
from studio.context import FoldContext
from studio.db import DATA_DIR
from studio.metrics import score
from studio.pipeline import check_model_features, schema, transform_partitions
from studio.serialization import json_safe
from studio.validation import ROW_ID, inner_split, splits


def read_dataset(dataset):
    return pl.read_parquet(
        DATA_DIR / 'datasets' / f'{dataset["id"]}.parquet'
    ).with_row_index(ROW_ID)


def model_frame(frame, features):
    result = frame.select(features).to_pandas()
    for column in result:
        if result[column].dtype == object or isinstance(
            result[column].dtype, __import__('pandas').StringDtype
        ):
            result[column] = result[column].astype('category')
    return result


def create_model(config, lab):
    algorithm = config['modelAlgorithm']
    params = dict(config['hyperparameters'])
    cls = model_class(algorithm, lab['problem'])
    allowed = set(cls().get_params()) | set(inspect.signature(cls).parameters)
    unknown = set(params) - allowed
    if unknown:
        raise ValueError(f'Unknown model parameters: {sorted(unknown)}')
    forbidden = {
        'device',
        'gpu_id',
        'devices',
        'task_type',
        'objective',
        'loss_function',
        'callbacks',
        'custom_metric',
        'custom_loss',
        'cat_features',
        'early_stopping_rounds',
        'use_best_model',
    }
    if forbidden & params.keys():
        raise ValueError(
            f'Unsupported CPU/tabular parameters: {sorted(forbidden & params.keys())}'
        )
    if algorithm == 'CatBoost':
        params.update(
            task_type='CPU', thread_count=2, verbose=False, allow_writing_files=False
        )
    else:
        params['n_jobs'] = 2
    if algorithm == 'XGBoost':
        params.update(device='cpu', enable_categorical=True)
        if config['earlyStopping']:
            params['early_stopping_rounds'] = config['earlyStoppingRounds']
    return cls(**params)


def fit_model(model, train, inner, context: FoldContext):
    config, lab = context.configuration, context.laboratory
    X = model_frame(train, config['features'])
    y = train[lab['targetVariable']].to_numpy()
    kwargs = {}
    if config['modelAlgorithm'] == 'CatBoost':
        kwargs['cat_features'] = [c for c in X if str(X[c].dtype) == 'category']
    if inner is not None:
        kwargs['eval_set'] = [
            (
                model_frame(inner, config['features']),
                inner[lab['targetVariable']].to_numpy(),
            )
        ]
        if config['modelAlgorithm'] == 'CatBoost':
            kwargs['early_stopping_rounds'] = config['earlyStoppingRounds']
        elif config['modelAlgorithm'] == 'LightGBM':
            from lightgbm import early_stopping

            kwargs['callbacks'] = [
                early_stopping(config['earlyStoppingRounds'], verbose=False)
            ]
        else:
            kwargs['verbose'] = False
    model.fit(X, y, **kwargs)


def predict(model, frame, config, lab):
    X = model_frame(frame, config['features'])
    if lab['problem'] == 'binary':
        return model.predict_proba(X)[:, 1]
    return model.predict(X)


def preview(dataset, lab, config):
    frame, _ = encode_target(read_dataset(dataset), lab)
    train_ids, _ = splits(frame, lab)[0]
    train = frame[train_ids.tolist()]
    if config['earlyStopping']:
        train, _ = inner_split(train, lab, config)
    train, _, reports, _ = transform_partitions(train, [], FoldContext(config, lab, 1))
    missing = [f for f in config['features'] if f not in train.columns]
    return {'steps': reports, 'columns': schema(train), 'invalidFeatures': missing}


def run_fold(frame, ids, context: FoldContext):
    config, lab = context.configuration, context.laboratory
    fold, directory = context.fold, context.artifact_directory
    train_ids, valid_ids = ids
    train, valid = frame[train_ids.tolist()], frame[valid_ids.tolist()]
    inner = None
    if config['earlyStopping']:
        train, inner = inner_split(train, lab, config)
    others = [valid] if inner is None else [valid, inner]
    started = time.perf_counter()
    train, others, reports, fitted = transform_partitions(train, others, context)
    for partition in [train, *others]:
        check_model_features(partition, config, lab, fold)
    model = create_model(config, lab)
    fit_model(model, train, others[1] if inner is not None else None, context)
    training_seconds = time.perf_counter() - started
    started = time.perf_counter()
    predictions = predict(model, others[0], config, lab)
    inference_seconds = time.perf_counter() - started
    train_predictions = predict(model, train, config, lab)
    threshold = config['classificationThreshold']
    scores = {
        m: score(m, others[0][lab['targetVariable']].to_numpy(), predictions, threshold)
        for m in lab['metrics']
    }
    train_scores = {
        m: score(
            m, train[lab['targetVariable']].to_numpy(), train_predictions, threshold
        )
        for m in lab['metrics']
    }
    joblib.dump(
        {'steps': fitted, 'model': model, 'configuration': config},
        directory / f'fold-{fold}.joblib',
    )
    preds = (
        others[0]
        .select(ROW_ID, lab['targetVariable'])
        .with_columns(pl.Series('prediction', predictions), pl.lit(fold).alias('fold'))
    )
    preds.write_parquet(directory / f'fold-{fold}.parquet')
    effective = (
        model.get_all_params()
        if config['modelAlgorithm'] == 'CatBoost'
        else model.get_params()
    )
    return {
        'fold': fold,
        'metrics': scores,
        'trainMetrics': train_scores,
        'trainingSeconds': training_seconds,
        'inferenceSeconds': inference_seconds,
        'effectiveParameters': json_safe(effective),
        **fitted_iterations(model, config['modelAlgorithm']),
        'schema': reports,
    }


def train(dataset, lab, config, job_id):
    frame = read_dataset(dataset)
    frame, classes = encode_target(frame, lab)
    directory = DATA_DIR / 'artifacts' / job_id
    directory.mkdir(parents=True, exist_ok=True)
    folds = []
    for fold, ids in enumerate(splits(frame, lab), 1):
        try:
            folds.append(
                run_fold(frame, ids, FoldContext(config, lab, fold, directory))
            )
        except Exception as error:
            raise ValueError(f'Fold {fold}: {error}') from error
    summary = {
        m: {
            'mean': float(np.mean([f['metrics'][m] for f in folds])),
            'std': float(np.std([f['metrics'][m] for f in folds])),
        }
        for m in lab['metrics']
    }
    versions = {
        p: importlib.metadata.version(p)
        for p in [
            'empiricml',
            'xgboost',
            'lightgbm',
            'catboost',
            'scikit-learn',
            'polars',
        ]
    }
    return {
        'folds': folds,
        'summary': summary,
        'versions': versions,
        'classes': classes,
    }


def encode_target(frame, lab):
    if lab['problem'] != 'binary':
        return frame, None
    target = lab['targetVariable']
    classes = sorted(frame[target].unique().to_list(), key=str)
    encoded = frame.with_columns(
        pl.col(target).replace_strict(dict(zip(classes, [0, 1])))
    )
    return encoded, classes
