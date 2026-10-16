"""Persist each reduced experiment through the normal evaluation/checkpoint path."""

from copy import deepcopy

from empml.feature_selection import features_without_importance
from studio.db import Record, insert, now, session, update
from studio.experiment_evaluation import train_experiment
from studio.importance import importance_result, saved_importance, submit_importance
from studio.jobs import job_data
from studio.records import require
from studio.schemas import FeatureImportanceInput


def run_selection(job):
    current_id = job['experimentId']
    progress = {
        'initial': job['configuration']['features'],
        'retained': job['configuration']['features'],
        'removed': [],
        'steps': [],
        'currentExperimentId': current_id,
        'phase': 'importance',
    }
    while True:
        with session() as db:
            lab = require(db, job['labId'], 'laboratory').data
            source = require(db, current_id, 'experiment').data
            analysis = submit_importance(
                db,
                lab['id'],
                FeatureImportanceInput(experimentId=current_id, nIters=job['nIters']),
            )
            db.flush()
            update(
                db.get(Record, analysis['id']),
                status='running',
                startedAt=now(),
                selectionId=job['id'],
            )
            update(db.get(Record, job['id']), progress=progress)
        table = saved_importance(lab, source, job['nIters'])
        removed = features_without_importance(table)
        outcome = importance_result(
            table, source['configuration']['features'], source['result']['folds']
        )
        retained = [f for f in source['configuration']['features'] if f not in removed]
        progress = {
            **progress,
            'retained': retained,
            'removed': [f for f in progress['initial'] if f not in retained],
            'steps': [
                *progress['steps'],
                {
                    'experimentId': current_id,
                    'importanceId': analysis['id'],
                    'features': source['configuration']['features'],
                    'removed': removed,
                    'retained': retained,
                },
            ],
        }
        reason = (
            'no-removal' if not removed else 'all-removed' if not retained else None
        )
        with session() as db:
            update(
                db.get(Record, analysis['id']),
                status='completed',
                result=outcome,
                finishedAt=now(),
            )
            if reason:
                progress.update(
                    phase='completed',
                    conclusion=reason,
                    finalExperimentId=current_id if retained else None,
                )
            else:
                child = create_reduced_experiment(
                    db, job, retained, len(progress['steps'])
                )
                progress.update(phase='training', currentExperimentId=child['id'])
            update(db.get(Record, job['id']), progress=progress)
        if reason:
            return progress
        train_reduced_experiment(job, child, progress)
        current_id = child['id']
        progress = {**progress, 'phase': 'importance'}


def create_reduced_experiment(db, job, features, step):
    lab = require(db, job['labId'], 'laboratory').data
    config = deepcopy(job['configuration'])
    config.update(features=features, name=f'{job["name"][:160]} · Selection {step}')
    return insert(
        db,
        'experiment',
        {
            **job_data(lab['id'], config, lab),
            'status': 'running',
            'startedAt': now(),
            'testDatasetId': job.get('testDatasetId'),
            'selection': {
                'id': job['id'],
                'sourceExperimentId': job['experimentId'],
                'sourceName': job['name'],
                'step': step,
            },
        },
        lab['id'],
    )


def train_reduced_experiment(job, child, progress):
    with session() as db:
        lab = require(db, job['labId'], 'laboratory').data
        dataset = require(db, lab['datasetId'], 'dataset').data
        test_dataset = (
            require(db, job['testDatasetId'], 'dataset').data
            if job.get('testDatasetId')
            else None
        )
    result, native_id, values = train_experiment(dataset, lab, child, test_dataset)
    with session() as db:
        update(db.get(Record, lab['id']), **values)
        update(
            db.get(Record, child['id']),
            status='completed',
            result=result,
            nativeExperimentId=native_id,
            finishedAt=now(),
        )
        update(db.get(Record, job['id']), progress={**progress, 'phase': 'importance'})


def fail_selection_children(db, identifier, error):
    from studio.records import records

    for record in records(db, 'experiment') + records(db, 'feature-importance'):
        if record.data['status'] == 'running' and (
            record.data.get('selectionId') == identifier
            or record.data.get('selection', {}).get('id') == identifier
        ):
            update(record, status='failed', error=str(error), finishedAt=now())
