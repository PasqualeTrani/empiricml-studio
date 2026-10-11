"""Independent analysis jobs; native fold results are published only on success."""

import math
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from studio.db import insert
from studio.experiments import runtime_versions
from studio.importance_pipeline import ImportancePipeline
from studio.jobs import validate_experiment
from studio.native_lab import create_lab
from studio.records import records, require
from studio.serialization import dataframe_table, json_safe
from studio.training import encode_target, read_dataset, splits


def submit_importance(db, laboratory_id, body):
    lab = require(db, laboratory_id, 'laboratory').data
    source = require(db, body.experimentId, 'experiment')
    if source.parent_id != laboratory_id or source.data['status'] != 'completed':
        raise ValueError('Select a completed experiment from this laboratory')
    config = deepcopy(source.data['configuration'])
    validate_experiment(config, lab)
    return insert(
        db,
        'feature-importance',
        {
            'labId': laboratory_id,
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


def importance_history(db, laboratory_id):
    require(db, laboratory_id, 'laboratory')
    return [
        {
            key: value
            for key, value in record.data.items()
            if key not in {'result', 'configuration'}
        }
        for record in records(db, 'feature-importance')
        if record.data['labId'] == laboratory_id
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
        return {
            'native': dataframe_table(table),
            'features': summarize_importance(table, config['features']),
            'folds': pipeline.estimator.folds,
            'versions': runtime_versions(),
        }
