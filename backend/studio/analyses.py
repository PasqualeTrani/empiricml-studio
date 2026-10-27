"""Queued feature selection and isolated native external-test evaluation."""

from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

import polars as pl
from empml.feature_selection import features_without_importance
from empml.pipeline import Pipeline
from studio.best_experiment import require_complete
from studio.db import insert
from studio.estimator import PipelineEstimator
from studio.experiments import runtime_versions
from studio.holdout import encode_test_target, validate_holdout
from studio.importance_pipeline import ImportancePipeline
from studio.jobs import validate_experiment
from studio.native_lab import FrameDownloader, WorkspaceLab, create_lab, metric_columns
from studio.records import records, require
from studio.serialization import dataframe_table, json_safe
from studio.training import encode_target, read_dataset, splits


def submit_analysis(db, laboratory_id, body, kind):
    lab = require(db, laboratory_id, 'laboratory').data
    source = require(db, body.experimentId, 'experiment')
    if source.parent_id != laboratory_id or source.data['status'] != 'completed':
        raise ValueError('Select a completed experiment from this laboratory')
    require_complete(db, laboratory_id, source.id)
    if kind == 'test-evaluation' and not lab.get('testDatasetId'):
        raise ValueError('Attach a test dataset before final evaluation')
    config = deepcopy(source.data['configuration'])
    validate_experiment(config, lab)
    return insert(
        db,
        kind,
        {
            'labId': laboratory_id,
            **({'analysisMode': 'saved-folds'} if kind == 'feature-selection' else {}),
            'experimentId': source.id,
            'name': source.data['name'],
            'configuration': config,
            'metric': lab['metrics'][0],
            'versions': runtime_versions(),
            'nIters': getattr(body, 'nIters', None),
            'testDatasetId': lab.get('testDatasetId'),
            'testDatasetName': lab.get('testDatasetName'),
            'cvRow': next(
                row
                for row in lab['results']['rows']
                if row['experiment_id'] == source.data['nativeExperimentId']
            ),
            'status': 'queued',
            'error': None,
            'result': None,
        },
        source.id,
    )


def analysis_history(db, laboratory_id, kind, experiment_id=None):
    require(db, laboratory_id, 'laboratory')
    return [
        {
            k: v
            for k, v in r.data.items()
            if k not in {'result', 'configuration', 'cvRow'}
        }
        for r in records(db, kind)
        if r.data['labId'] == laboratory_id
        and (experiment_id is None or r.parent_id == experiment_id)
    ]


def derived_configuration(config, features):
    result = deepcopy(config)
    preset = result.pop('baselinePreset', None)
    if preset:
        result['baselinePresetId'] = preset['id']
    result.update(
        features=features,
        name=f'{config["name"][:177]} · Feature selezionate',
        editor={'mode': 'single', 'parameter': '', 'values': []},
    )
    return result


def select_features(dataset, lab, job):
    config = deepcopy(job['configuration'])
    initial = list(config['features'])
    frame, _ = encode_target(read_dataset(dataset), lab)
    steps = []
    with TemporaryDirectory(prefix='studio-selection-') as temporary:
        native = create_lab(frame, {**lab, 'id': temporary}, splits(frame, lab))
        native.metric.threshold = config['classificationThreshold']
        while config['features']:
            pipeline = ImportancePipeline(config, lab, Path(temporary))
            table = native.permutation_feature_importance(
                pipeline, config['features'], n_iters=job['nIters'], verbose=False
            )
            removed = features_without_importance(table)
            steps.append(
                {
                    'features': list(config['features']),
                    'removed': removed,
                    'native': dataframe_table(table),
                    'folds': pipeline.estimator.folds,
                }
            )
            config = {
                **config,
                'features': [f for f in config['features'] if f not in removed],
            }
            if not removed:
                break
    return {
        'initial': initial,
        'retained': config['features'],
        'removed': [f for f in initial if f not in config['features']],
        'steps': steps,
        'criterion': 'Native mean importance <= 0',
        'configuration': job['configuration'],
        'draft': derived_configuration(config, config['features']),
        'versions': runtime_versions(),
    }


def evaluate_test(dataset, test_dataset, lab, job):
    train = read_dataset(dataset)
    test = read_dataset(test_dataset)
    validate_holdout(train, test, lab)
    train, classes = encode_target(train, lab)
    test = encode_test_target(test, lab, classes)
    config = job['configuration']
    with TemporaryDirectory(prefix='studio-test-') as temporary:
        native = create_lab(train, {**lab, 'id': temporary}, [], RefitLab)
        native.test_downloader = FrameDownloader(test)
        native.test = test.lazy()
        for metric in native.metrics:
            metric.threshold = config['classificationThreshold']
        identifier = job['cvRow']['experiment_id']
        native.experiment_ids[identifier] = 'refit'
        native.results = pl.DataFrame(
            [
                {
                    key: float('nan')
                    if value is None
                    and key.startswith(('cv_mean_score', 'cv_std_score'))
                    else value
                    for key, value in job['cvRow'].items()
                }
            ]
        )
        estimator = PipelineEstimator(
            config, lab, native._artifacts.experiment_directory(identifier)
        )
        pipeline = Pipeline(
            [('model', estimator)],
            name=config['name'],
            description=config['description'],
        )
        native._artifacts.save_pipeline(pipeline, identifier)
        outcome = native.run_experiment_on_test(
            identifier, store_preds=False, verbose=False
        )
        # The native method loads its own pipeline; persist fit metadata from that fit.
        fitted = native.refit_pipeline
        columns = metric_columns(lab)
        metrics = [
            {
                'name': name,
                'cv': job['cvRow'][columns.name('cv_mean_score', index)],
                'train': outcome[columns.name('train_score', index)],
                'test': outcome[columns.name('validation_score', index)],
            }
            for index, name in enumerate(lab['metrics'], 1)
        ]
        return json_safe(
            {
                'native': outcome,
                'metrics': metrics,
                'configuration': config,
                'versions': runtime_versions(),
                'classes': classes,
                'folds': fitted['model'].folds,
            }
        )


class RefitLab(WorkspaceLab):
    def retrieve_pipeline(self, experiment_id):
        self.refit_pipeline = super().retrieve_pipeline(experiment_id)
        return self.refit_pipeline
