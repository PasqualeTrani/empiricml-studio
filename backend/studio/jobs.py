"""Experiment and preview submission within the caller's transaction."""

from studio.catalog import build_transformer
from studio.db import insert
from studio.pipeline import check_inputs
from studio.records import require
from studio.training import create_model
from studio.validation import ROW_ID, supported_protocol


def submit_experiment(db, laboratory_id, body):
    config = body.model_dump()
    lab = require(db, laboratory_id, 'laboratory').data
    supported_protocol(lab)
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
    return _insert_job(db, laboratory_id, config, 'experiment')


def submit_preview(db, laboratory_id, body):
    config = body.model_dump()
    lab = require(db, laboratory_id, 'laboratory').data
    supported_protocol(lab)
    _check_protected_features(config, lab)
    return _insert_job(db, laboratory_id, config, 'preview')


def _check_protected_features(config, lab):
    if {ROW_ID, lab['targetVariable']} & set(config['features']):
        raise ValueError('Target and technical identifiers are protected')


def _insert_job(db, laboratory_id, config, kind):
    return insert(
        db,
        kind,
        {
            'name': config['name'],
            'description': config['description'],
            'labId': laboratory_id,
            'modelAlgorithm': config['modelAlgorithm'],
            'configuration': config,
            'status': 'queued',
            'error': None,
            'result': None,
            'nativeExperimentId': None,
        },
        laboratory_id,
    )
