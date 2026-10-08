"""CPU model execution with native defaults and isolated outer evaluation."""

import inspect

import polars as pl
from studio.catalog import model_class
from studio.context import FoldContext
from studio.db import DATA_DIR
from studio.pipeline import BlockedStep, schema, transform_partitions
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
    blocked = None
    try:
        train, _, reports, _ = transform_partitions(
            train, [], FoldContext(config, lab, 1)
        )
    except BlockedStep as error:
        train, reports = error.frame, error.reports
        blocked = {'stepId': error.step_id, 'message': str(error)}
    missing = [f for f in config['features'] if f not in train.columns]
    return {
        'steps': reports,
        'columns': schema(train),
        'invalidFeatures': missing,
        'blockedStep': blocked,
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
