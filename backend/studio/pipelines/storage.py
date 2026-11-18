"""Transactional definitions and immutable accepted training configurations."""

from copy import deepcopy

from fastapi import HTTPException
from studio.catalog import build_transformer
from studio.dataset_settings import DatasetSelection, next_run
from studio.db import insert, update
from studio.jobs import normalize_training_controls
from studio.pipeline import check_inputs
from studio.pipelines.ownership import acquire, release
from studio.project_datasets import snapshot
from studio.records import records, require
from studio.schemas import PipelineInput
from studio.training import create_model
from studio.validation import ROW_ID

ACTIVE = {'waiting', 'queued', 'running'}


def runs(db, identifier):
    return sorted(
        records(db, 'pipeline-run', identifier),
        key=lambda r: r.data['createdAt'],
        reverse=True,
    )


def ensure_idle(db, record):
    if any(r.data['status'] in ACTIVE for r in runs(db, record.id)):
        raise HTTPException(409, 'Pipeline has an active training run')


def summary(db, record):
    history = runs(db, record.id)
    dataset = require(db, record.data['projectDatasetId'])
    successful = next(
        (r.data for r in history if r.id == record.data.get('latestSuccessfulRunId')),
        None,
    )
    return {
        **record.data,
        'datasetName': dataset.data['name'],
        'operation': history[0].data if history else None,
        'inference': {
            'runId': successful['id'],
            'problem': successful['problem'],
            'positiveClass': (successful['result'].get('classes') or [None, None])[1]
            if successful['problem'] == 'binary'
            else None,
        }
        if successful
        else None,
    }


def validate(config, values):
    normalize_training_controls(config, values)
    if not config['features']:
        raise ValueError('Select at least one model feature')
    protected = {ROW_ID, values['targetVariable']}
    if protected & set(config['features']):
        raise ValueError('Target and technical identifiers are protected')
    for step in config['steps']:
        build_transformer(step)
        check_inputs(step['parameters'], protected)
    create_model(config, values)


def save(db, project_id, body, identifier=None):
    require(db, project_id, 'project')
    dataset = require(db, body.projectDatasetId, 'project-dataset')
    if dataset.parent_id != project_id:
        raise ValueError('Dataset belongs to another project')
    config, provenance = resolved_configuration(db, project_id, body)
    config.update(name=body.name, description=body.description)
    values = body.model_dump(
        exclude={'revision', 'launch', 'sourceExperimentId', 'partitionMode'}
    )
    values.update(configuration=config, projectId=project_id)
    validate(config, values)
    validate_snapshot(db, project_id, dataset.id, values)
    if identifier:
        record = require(db, identifier, 'trained-pipeline')
        ensure_idle(db, record)
        if body.revision != record.data['revision']:
            raise HTTPException(
                409, 'Pipeline revision conflict; reload before editing'
            )
        if record.data['projectDatasetId'] != dataset.id or not body.cron:
            release(db, record)
        due = (
            record.data.get('nextRunAt')
            if body.cron == record.data.get('cron')
            else None
        )
        update(record, **values, revision=record.data['revision'] + 1)
    else:
        data = insert(
            db,
            'trained-pipeline',
            {
                **values,
                'revision': 1,
                'provenance': provenance,
                'latestSuccessfulRunId': None,
            },
            project_id,
        )
        db.flush()
        record = require(db, data['id'])
        due = None
    if body.cron:
        acquire(db, record, dataset, body.granularity)
    update(record, nextRunAt=(due or next_run(body.cron)) if body.cron else None)
    if body.launch:
        submit(db, record)
    return summary(db, record)


def submit(db, pipeline, producer=None):
    ensure_idle(db, pipeline)
    values = deepcopy(pipeline.data)
    selected = (
        None
        if producer
        else snapshot(
            db,
            pipeline.parent_id,
            DatasetSelection(projectDatasetId=values['projectDatasetId']),
        )
    )
    return insert(
        db,
        'pipeline-run',
        {
            'name': values['name'],
            'pipelineId': pipeline.id,
            'projectId': pipeline.parent_id,
            'projectDatasetId': values['projectDatasetId'],
            'revision': values['revision'],
            'configuration': values['configuration'],
            'targetVariable': values['targetVariable'],
            'problem': values['problem'],
            'provenance': values.get('provenance'),
            'snapshotId': selected['id'] if selected else None,
            'producerJobId': producer['id'] if producer else None,
            'trigger': 'scheduled' if producer else 'manual',
            'status': 'waiting' if producer else 'queued',
            'error': None,
            'result': None,
        },
        pipeline.id,
    )


def resolved_configuration(db, project_id, body):
    config = body.configuration.model_dump()
    provenance = None
    if body.sourceExperimentId:
        experiment = require(db, body.sourceExperimentId, 'experiment')
        lab = require(db, experiment.parent_id, 'laboratory')
        if lab.parent_id != project_id or experiment.data['status'] not in {
            'completed',
            'stopped',
        }:
            raise ValueError('Select a resolved experiment from this project')
        config = PipelineInput(
            **{
                k: v
                for k, v in experiment.data['configuration'].items()
                if k in PipelineInput.model_fields
            }
        ).model_dump()
        recipe = experiment.data['configuration'].get('baselinePreset')
        if recipe and not config.get('baselinePresetId'):
            config['baselinePresetId'] = recipe['id']
        config['earlyStopping'] = False
        if (
            body.targetVariable != lab.data['targetVariable']
            or body.problem != lab.data['problem']
        ):
            raise ValueError('Experiment target and problem must be preserved')
        provenance = {'experimentId': experiment.id, 'laboratoryId': lab.id}
    return config, provenance


def validate_snapshot(db, project_id, dataset_id, values):
    selected = snapshot(db, project_id, DatasetSelection(projectDatasetId=dataset_id))
    from studio.pipelines.training import preview

    checked = preview(selected, values)
    if checked['blockedStep'] or checked['invalidFeatures']:
        raise ValueError(
            checked['blockedStep']['message']
            if checked['blockedStep']
            else f'Unavailable features: {checked["invalidFeatures"]}'
        )
