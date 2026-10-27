"""Persistent laboratory Best with revision-guarded worker promotion."""

from studio.db import update
from studio.records import require


def best_state(lab):
    return {
        'bestExperimentId': lab.get('bestExperimentId'),
        'bestRevision': lab.get('bestRevision', 0),
    }


def fully_evaluated(experiment, lab):
    rows = (experiment.get('result') or {}).get('details', {}).get('rows', [])
    count = lab.get('partitionCount', lab['cvFolds'])
    return (
        experiment['status'] == 'completed'
        and experiment.get('nativeExperimentId') is not None
        and len(rows) == count
        and {row.get('fold_number') for row in rows} == set(range(1, count + 1))
    )


def require_complete(db, laboratory_id, experiment_id):
    experiment = require(db, experiment_id, 'experiment')
    lab = require(db, laboratory_id, 'laboratory')
    if experiment.parent_id != lab.id or not fully_evaluated(experiment.data, lab.data):
        raise ValueError('Select a fully evaluated experiment from this laboratory')
    return experiment.data


def set_best(db, laboratory_id, experiment_id):
    require_complete(db, laboratory_id, experiment_id)
    lab = require(db, laboratory_id, 'laboratory')
    if lab.data.get('bestExperimentId') != experiment_id:
        update(
            lab,
            bestExperimentId=experiment_id,
            bestRevision=lab.data.get('bestRevision', 0) + 1,
        )
    return best_state(lab.data)


def execution_reference(db, lab, options):
    if not any(options.values()):
        return None
    identifier = lab.get('bestExperimentId')
    if not identifier:
        raise ValueError('Select a Best experiment before enabling execution options')
    experiment = require_complete(db, lab['id'], identifier)
    return {
        'experimentId': identifier,
        'nativeExperimentId': experiment['nativeExperimentId'],
        'bestRevision': lab.get('bestRevision', 0),
    }


def promote_best(lab_record, experiment):
    reference = experiment.get('executionReference')
    if (
        reference
        and experiment.get('executionOptions', {}).get('autoUpdateBest')
        and fully_evaluated(experiment, lab_record.data)
        and experiment['result'].get('bestComparison', {}).get('passed')
        and lab_record.data.get('bestRevision', 0) == reference['bestRevision']
    ):
        update(
            lab_record,
            bestExperimentId=experiment['id'],
            bestRevision=reference['bestRevision'] + 1,
        )
