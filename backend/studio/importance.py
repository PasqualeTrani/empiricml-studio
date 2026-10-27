"""Independent analysis jobs; native fold results are published only on success."""

import math
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from studio.best_experiment import require_complete
from studio.db import DATA_DIR, insert, session
from studio.experiments import runtime_versions
from studio.importance_pipeline import ImportancePipeline, SavedImportancePipeline
from studio.jobs import validate_experiment
from studio.native_lab import create_lab, restore_lab
from studio.records import records, require
from studio.serialization import dataframe_table, json_safe
from studio.training import encode_target, read_dataset, splits


def submit_importance(db, laboratory_id, body):
    lab = require(db, laboratory_id, 'laboratory').data
    source = require(db, body.experimentId, 'experiment')
    if source.parent_id != laboratory_id or source.data['status'] != 'completed':
        raise ValueError('Select a completed experiment from this laboratory')
    require_complete(db, laboratory_id, source.id)
    config = deepcopy(source.data['configuration'])
    validate_experiment(config, lab)
    return insert(
        db,
        'feature-importance',
        {
            'labId': laboratory_id,
            'analysisMode': 'saved-folds',
            'experimentId': source.id,
            'name': source.data['name'],
            'configuration': config,
            'features': list(config['features']),
            'metric': lab['metrics'][0],
            'nIters': body.nIters,
            'versions': runtime_versions(),
            'status': 'queued',
            'error': None,
            'result': None,
        },
        source.id,
    )


def importance_history(db, laboratory_id, experiment_id=None):
    require(db, laboratory_id, 'laboratory')
    return [
        {
            key: value
            for key, value in record.data.items()
            if key not in {'result', 'configuration'}
        }
        for record in records(db, 'feature-importance')
        if record.data['labId'] == laboratory_id
        and (experiment_id is None or record.parent_id == experiment_id)
    ]


def summarize_importance(table, features):
    result = []
    for feature in features:
        values = table[feature].to_list()
        finite = [
            value for value in values if value is not None and math.isfinite(value)
        ]
        result.append(
            {
                'feature': feature,
                'mean': sum(finite) / len(finite) if finite else None,
                'finiteFolds': len(finite),
                'folds': json_safe(values),
            }
        )
    return result


def analyze_importance(dataset, lab, job):
    if job.get('analysisMode') == 'saved-folds':
        with session() as db:
            source = require(db, job['experimentId'], 'experiment').data
        table = saved_importance(lab, source, job['nIters'])
        return importance_result(
            table, source['configuration']['features'], source['result']['folds']
        )
    config = job['configuration']
    frame, _ = encode_target(read_dataset(dataset), lab)
    # A fresh Lab computes importance only; it never restores/publishes a checkpoint.
    with TemporaryDirectory(prefix='studio-importance-') as temporary:
        native = create_lab(frame, {**lab, 'id': temporary}, splits(frame, lab))
        native.metric.threshold = config['classificationThreshold']
        pipeline = ImportancePipeline(config, lab, Path(temporary))
        table = native.permutation_feature_importance(
            pipeline,
            config['features'],
            n_iters=job['nIters'],
            verbose=False,
        )
        return importance_result(table, config['features'], pipeline.estimator.folds)


def saved_importance(lab, source, iterations):
    """Read committed data/partitions and fold artifacts without changing any files."""
    if not lab.get('checkpoint'):
        raise ValueError('Saved importance requires a committed laboratory checkpoint')
    try:
        native = restore_lab(lab)
    except Exception as error:
        raise ValueError(
            f'Laboratory checkpoint is unavailable or incompatible: {error}'
        ) from error
    identifier = source['nativeExperimentId']
    folds = source['result']['folds']
    if (
        source['labId'] != lab['id']
        or native.experiment_ids.get(identifier) != source['id']
        or native.name != lab['id']
        or native.target != lab['targetVariable']
    ):
        raise ValueError('Saved experiment and laboratory checkpoint do not match')
    if (
        native.n_folds != len(folds)
        or len(native.cv_indexes) != len(folds)
        or native._details_of(identifier).height != len(folds)
    ):
        raise ValueError('Saved experiment and laboratory checkpoint do not match')
    config = source['configuration']
    directory = DATA_DIR / 'artifacts' / lab['id'] / source['id']
    pipeline = SavedImportancePipeline(config, lab, directory, folds)
    native.metric.threshold = config['classificationThreshold']
    table = native.permutation_feature_importance(
        pipeline, config['features'], n_iters=iterations, verbose=False
    )
    return table


def importance_result(table, features, folds):
    return {
        'native': dataframe_table(table),
        'features': summarize_importance(table, features),
        'folds': folds,
        'versions': runtime_versions(),
    }
