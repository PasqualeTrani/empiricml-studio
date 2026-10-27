"""Experiment and preview submission within the caller's transaction."""

import json
from copy import deepcopy
from uuid import uuid4

from studio.baselines import baseline_catalog
from studio.catalog import build_transformer
from studio.db import insert
from studio.pipeline import check_inputs
from studio.records import require
from studio.schemas import PipelineInput
from studio.training import create_model
from studio.validation import ROW_ID, supported_protocol


def submit_experiment(db, laboratory_id, body):
    config = body.model_dump()
    lab = require(db, laboratory_id, 'laboratory').data
    validate_experiment(config, lab)
    return _insert_job(db, laboratory_id, config, 'experiment')


def validate_experiment(config, lab):
    supported_protocol(lab)
    normalize_training_controls(config, lab)
    if not config['features']:
        raise ValueError('Select at least one model feature before starting')
    _check_protected_features(config, lab)
    for step in config['steps']:
        if any(
            value == []
            for key, value in step['parameters'].items()
            if key in {'features', 'feature_pairs'}
        ):
            raise ValueError(f'Step {step["id"]}: select at least one input feature')
        build_transformer(step)
        check_inputs(step['parameters'], {ROW_ID, lab['targetVariable']})
    create_model(config, lab)
    if config.get('targetTransform'):
        from studio.target import transform_target
        from studio.training import read_dataset

        transform_target(
            read_dataset({'id': lab['datasetId']}),
            config['targetTransform'],
            lab['targetVariable'],
        )


def normalize_training_controls(config, lab):
    if config.get('targetTransform') and lab['problem'] != 'regression':
        raise ValueError('Target transformations apply to regression only')
    if config.get('baselinePresetId'):
        if config.get('editor', {}).get('mode', 'single') != 'single':
            raise ValueError('Baseline recipes require single mode')
        presets = {p['id']: p for p in baseline_catalog(lab['problem'])}
        preset = presets.get(config['baselinePresetId'])
        if not preset or preset['modelAlgorithm'] != config['modelAlgorithm']:
            raise ValueError('Invalid baseline recipe for the selected model')
        if config['hyperparameters'] or config['earlyStopping']:
            raise ValueError(
                'Baseline recipes require fixed parameters and disabled early stopping'
            )
        config['baselinePreset'] = preset


def submit_preview(db, laboratory_id, body):
    config = body.model_dump()
    lab = require(db, laboratory_id, 'laboratory').data
    supported_protocol(lab)
    normalize_training_controls(config, lab)
    _check_protected_features(config, lab)
    return _insert_job(db, laboratory_id, config, 'preview')


def _check_protected_features(config, lab):
    if {ROW_ID, lab['targetVariable']} & set(config['features']):
        raise ValueError('Target and technical identifiers are protected')


def _insert_job(db, laboratory_id, config, kind):
    lab = require(db, laboratory_id, 'laboratory').data
    return insert(db, kind, job_data(laboratory_id, config, lab), laboratory_id)


def job_data(laboratory_id, config, lab):
    return {
        'name': config['name'],
        'description': config['description'],
        'labId': laboratory_id,
        'modelAlgorithm': config['modelAlgorithm'],
        'configuration': config,
        'status': 'queued',
        'error': None,
        'result': None,
        'nativeExperimentId': None,
        'testDatasetId': lab.get('testDatasetId'),
    }


def submit_baselines(db, laboratory_id, body):
    lab = require(db, laboratory_id, 'laboratory').data
    configs = []
    for preset in baseline_catalog(lab['problem']):
        config = PipelineInput(
            **body.model_dump(), modelAlgorithm=preset['modelAlgorithm']
        ).model_dump()
        config['baselinePreset'] = preset
        config['name'] = f'{body.name} · {preset["id"]}'
        configs.append(config)
    return submit_launch(
        db, laboratory_id, configs, {'name': body.name, 'type': 'baseline'}
    )


def submit_multi_run(db, laboratory_id, body):
    if body.configuration.baselinePresetId:
        raise ValueError('Baseline recipes require single mode')
    configs = []
    for value in body.values:
        config = deepcopy(body.configuration.model_dump())
        config['hyperparameters'][body.parameter] = value
        label = json.dumps(value, ensure_ascii=False, sort_keys=True)
        config['name'] = f'{body.configuration.name} · {body.parameter}={label}'
        configs.append(config)
    return submit_launch(
        db,
        laboratory_id,
        configs,
        {
            'name': body.configuration.name,
            'type': 'multi-run',
            'parameter': body.parameter,
        },
    )


def submit_launch(db, laboratory_id, configs, metadata):
    metadata = dict(metadata)
    batch = metadata.pop('batch', None)
    options = metadata.pop('executionOptions', None)
    # Validate every independent configuration before publishing any queued job.
    lab = require(db, laboratory_id, 'laboratory').data
    for config in configs:
        validate_experiment(config, lab)
    launch_id = uuid4().hex
    experiments = []
    for position, config in enumerate(configs, 1):
        launch = {
            **metadata,
            'id': launch_id,
            'position': position,
            'total': len(configs),
        }
        if metadata['type'] == 'hpo':
            launch['combination'] = {
                key: config['hyperparameters'][key] for key in metadata['parameterGrid']
            }
        if 'parameter' in metadata:
            launch['value'] = config['hyperparameters'][metadata['parameter']]
        experiments.append(
            insert(
                db,
                'experiment',
                {
                    **job_data(laboratory_id, config, lab),
                    'launch': launch,
                    **({'executionOptions': options} if options is not None else {}),
                    **(
                        {'batch': {**batch, 'position': batch['offset'] + position}}
                        if batch
                        else {}
                    ),
                },
                laboratory_id,
            )
        )
    return {'launchId': launch_id, 'experiments': experiments}
