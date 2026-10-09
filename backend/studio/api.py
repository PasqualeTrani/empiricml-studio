"""Versioned API for a private single-user workspace."""

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy import select
from studio.artifacts import remove_artifacts
from studio.catalog import (
    build_transformer,
    model_catalog,
    model_metadata,
    transformer_catalog,
)
from studio.comparison import compare
from studio.datasets import upload_dataset
from studio.db import DATA_DIR, Record, insert, session, update
from studio.metrics import CLASSIFICATION, METRIC_CATALOG, REGRESSION
from studio.native_lab import empty_results, forget_experiment
from studio.pipeline import check_inputs
from studio.records import records, require
from studio.schemas import ComparisonInput, LaboratoryInput, PipelineInput, ProjectInput
from studio.serialization import json_safe
from studio.training import create_model, read_dataset
from studio.validation import ROW_ID, VALIDATION_CATALOG, splits, supported_protocol

app = FastAPI(
    title='EmpiricML Studio',
    version='1.0.0',
    openapi_url='/api/v1/openapi.json',
    docs_url='/api/v1/docs',
)
PREFIX = '/api/v1'


@app.exception_handler(ValueError)
async def value_error_handler(_, error):
    return JSONResponse(status_code=422, content={'detail': str(error)})


@app.get(PREFIX + '/health')
def health():
    with session() as db:
        db.execute(select(Record.id).limit(1))
    return {'status': 'ok'}


@app.get(PREFIX + '/catalogs')
def catalogs(problem: str = 'regression'):
    return {
        'transformers': transformer_catalog(),
        'models': model_catalog(problem),
        'modelMetadata': model_metadata(problem),
        'metrics': METRIC_CATALOG,
        'validationMethods': VALIDATION_CATALOG,
    }


@app.get(PREFIX + '/projects')
def projects():
    with session() as db:
        result = []
        for project in records(db, 'project'):
            labs = []
            for lab in records(db, 'laboratory', project.id):
                labs.append(
                    {
                        **lab.data,
                        'results': lab.data.get('results', empty_results(lab.data)),
                        'experiments': [
                            r.data for r in records(db, 'experiment', lab.id)
                        ],
                    }
                )
            result.append({**project.data, 'laboratories': labs})
        return result


@app.post(PREFIX + '/projects', status_code=201)
def create_project(body: ProjectInput):
    with session() as db:
        return {**insert(db, 'project', body.model_dump()), 'laboratories': []}


@app.get(PREFIX + '/datasets')
def datasets():
    with session() as db:
        return [r.data for r in records(db, 'dataset')]


@app.post(PREFIX + '/datasets', status_code=201)
async def upload(file: UploadFile = File(...), separator: str | None = Form(None)):
    with session() as db:
        return await upload_dataset(db, file, separator)


@app.get(PREFIX + '/datasets/{identifier}')
def dataset_detail(identifier: str):
    with session() as db:
        return require(db, identifier, 'dataset').data


@app.post(PREFIX + '/projects/{identifier}/laboratories', status_code=201)
def create_lab(identifier: str, body: LaboratoryInput):
    with session() as db:
        require(db, identifier, 'project')
        dataset = require(db, body.datasetId, 'dataset').data
        columns = {c['name'] for c in dataset['columns']}
        for name in [body.targetVariable, body.groupColumn, body.dateColumn]:
            if name is not None and name not in columns:
                raise ValueError(f'Column does not exist: {name}')
        allowed = REGRESSION if body.problem == 'regression' else CLASSIFICATION
        if not set(body.metrics) <= allowed or len(set(body.metrics)) != len(
            body.metrics
        ):
            raise ValueError('Select unique metrics applicable to the problem')
        lab = body.model_dump()
        frame = read_dataset(dataset)
        target = frame[body.targetVariable]
        if target.null_count() or (body.problem == 'binary' and target.n_unique() != 2):
            raise ValueError(
                'Target must have no missing values and binary targets exactly two classes'
            )
        if target.dtype.is_float() and not target.is_finite().all():
            raise ValueError('Target must contain finite values')
        if body.groupColumn and frame[body.groupColumn].null_count():
            raise ValueError('Group column must not contain missing values')
        if body.problem == 'regression' and not target.dtype.is_numeric():
            raise ValueError('Regression requires a numeric target')
        lab['partitionCount'] = len(splits(frame, lab))
        return {
            **insert(
                db,
                'laboratory',
                {
                    **lab,
                    'projectId': identifier,
                    'datasetName': dataset['name'],
                    'datasetRows': dataset['rows'],
                    'datasetFeatures': len(columns),
                    'results': empty_results(lab),
                    'checkpoint': None,
                    'comparisonDetail': 'Test di permutazione'
                    if body.comparisonMode == 'statistical'
                    else 'Soglia percentuale',
                },
                identifier,
            ),
            'experiments': [],
        }


@app.get(PREFIX + '/laboratories/{identifier}')
def laboratory_detail(identifier: str):
    with session() as db:
        return {
            **require(db, identifier, 'laboratory').data,
            'experiments': [r.data for r in records(db, 'experiment', identifier)],
        }


@app.get(PREFIX + '/laboratories/{identifier}/pipelines')
def pipelines(identifier: str):
    with session() as db:
        require(db, identifier, 'laboratory')
        return [r.data for r in records(db, 'pipeline', identifier)]


@app.post(PREFIX + '/laboratories/{identifier}/pipelines', status_code=201)
def save_pipeline(identifier: str, body: PipelineInput):
    with session() as db:
        require(db, identifier, 'laboratory')
        return insert(db, 'pipeline', {'configuration': body.model_dump()}, identifier)


@app.put(PREFIX + '/pipelines/{identifier}')
def edit_pipeline(identifier: str, body: PipelineInput):
    with session() as db:
        record = require(db, identifier, 'pipeline')
        update(record, configuration=body.model_dump())
        return record.data


def enqueue(identifier, body, kind):
    config = body.model_dump()
    with session() as db:
        lab = require(db, identifier, 'laboratory').data
        supported_protocol(lab)
        if kind == 'experiment' and not config['features']:
            raise ValueError('Select at least one model feature before starting')
        if {ROW_ID, lab['targetVariable']} & set(config['features']):
            raise ValueError('Target and technical identifiers are protected')
        for step in config['steps'] if kind == 'experiment' else []:
            if kind == 'experiment' and any(
                value == []
                for key, value in step['parameters'].items()
                if key in {'features', 'feature_pairs'}
            ):
                raise ValueError(
                    f'Step {step["id"]}: select at least one input feature'
                )
            build_transformer(step)
            check_inputs(step['parameters'], {ROW_ID, lab['targetVariable']})
        if kind == 'experiment':
            create_model(config, lab)
        return insert(
            db,
            kind,
            {
                'name': body.name,
                'description': body.description,
                'labId': identifier,
                'modelAlgorithm': body.modelAlgorithm,
                'configuration': config,
                'status': 'queued',
                'error': None,
                'result': None,
                'nativeExperimentId': None,
            },
            identifier,
        )


@app.post(PREFIX + '/laboratories/{identifier}/experiments', status_code=202)
def start_experiment(identifier: str, body: PipelineInput):
    return enqueue(identifier, body, 'experiment')


@app.post(PREFIX + '/laboratories/{identifier}/previews', status_code=202)
def start_preview(identifier: str, body: PipelineInput):
    return enqueue(identifier, body, 'preview')


@app.get(PREFIX + '/jobs/{identifier}')
def job(identifier: str):
    with session() as db:
        record = require(db, identifier)
        if record.kind not in {'experiment', 'preview'}:
            raise HTTPException(404, 'Job not found')
        return record.data


@app.post(PREFIX + '/laboratories/{identifier}/comparisons')
def comparison(identifier: str, body: ComparisonInput):
    with session() as db:
        lab = require(db, identifier, 'laboratory').data
        reference = require(db, body.referenceId, 'experiment')
        candidate = require(db, body.candidateId, 'experiment')
        if reference.parent_id != identifier or candidate.parent_id != identifier:
            raise ValueError('Compare experiments from the same immutable laboratory')
        if any(r.data['status'] != 'completed' for r in [reference, candidate]):
            raise ValueError('Both experiments must be completed')
        return json_safe(compare(reference.data, candidate.data, lab))


def descendants(db, identifier):
    result = [require(db, identifier)]
    for record in list(db.scalars(select(Record))):
        if record.parent_id == identifier:
            result.extend(descendants(db, record.id))
    return result


@app.delete(PREFIX + '/records/{identifier}', status_code=204)
def delete_record(identifier: str):
    with session() as db:
        record = require(db, identifier)
        children = descendants(db, identifier)
        if any(r.data.get('status') in {'queued', 'running'} for r in children):
            raise HTTPException(409, 'Deletion blocked while jobs are active')
        if record.kind == 'dataset' and any(
            r.data['datasetId'] == identifier for r in records(db, 'laboratory')
        ):
            raise HTTPException(409, 'Dataset is referenced by an immutable laboratory')
        if record.kind == 'experiment' and record.data.get('nativeExperimentId'):
            lab = require(db, record.parent_id, 'laboratory')
            if any(
                r.data['status'] in {'queued', 'running'}
                for r in records(db, 'experiment', lab.id)
            ):
                raise HTTPException(409, 'Laboratory has active jobs')
            update(lab, **forget_experiment(lab.data, record.data))
        for child in reversed(children):
            if child.kind == 'laboratory':
                remove_artifacts(child.id)
            elif child.kind == 'experiment':
                remove_artifacts(f'{child.parent_id}/{child.id}')
            db.delete(child)
        if record.kind == 'dataset':
            (DATA_DIR / 'datasets' / f'{identifier}.parquet').unlink(missing_ok=True)


@app.get(PREFIX + '/projects/{identifier}')
def project_detail(identifier: str):
    with session() as db:
        project = require(db, identifier, 'project')
        return {
            **project.data,
            'laboratories': [r.data for r in records(db, 'laboratory', identifier)],
        }


@app.get(PREFIX + '/laboratories/{identifier}/experiments')
def experiment_list(identifier: str):
    with session() as db:
        require(db, identifier, 'laboratory')
        return [r.data for r in records(db, 'experiment', identifier)]


@app.get(PREFIX + '/experiments/{identifier}')
def experiment_detail(identifier: str):
    with session() as db:
        return require(db, identifier, 'experiment').data
