"""Run and checkpoint native experiments without publishing partial results."""

import importlib.metadata

from empml.pipeline import Pipeline
from studio.estimator import PipelineEstimator
from studio.native_lab import checkpoint_values, create_lab, restore_lab
from studio.serialization import dataframe_table, json_safe
from studio.training import encode_target, read_dataset, splits


def train(dataset, lab, config, job_id):
    frame, classes = encode_target(read_dataset(dataset), lab)
    native = (
        restore_lab(lab)
        if lab.get('checkpoint')
        else create_lab(frame, lab, splits(frame, lab))
    )
    identifier = native.next_experiment_id
    native.experiment_ids[identifier] = job_id
    for metric in native.metrics:
        metric.threshold = config['classificationThreshold']
    directory = native._artifacts.experiment_directory(identifier)
    estimator = PipelineEstimator(config, lab, directory)
    pipeline = Pipeline(
        [('model', estimator)], name=config['name'], description=config['description']
    )
    native.run_experiment(
        pipeline, eval_overfitting=True, store_preds=True, verbose=False
    )
    result = {
        'details': dataframe_table(native._details_of(identifier)),
        'folds': estimator.folds,
        'versions': runtime_versions(),
        'classes': json_safe(classes),
    }
    return result, identifier, checkpoint_values(native)


def runtime_versions():
    return {
        name: importlib.metadata.version(name)
        for name in [
            'empiricml',
            'xgboost',
            'lightgbm',
            'catboost',
            'scikit-learn',
            'polars',
        ]
    }
