"""Versioned API for a private single-user workspace."""

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy import select, text
from studio.analyses import analysis_history as child_history
from studio.analyses import submit_analysis
from studio.baselines import baseline_catalog
from studio.batches import submit_batch
from studio.best_experiment import best_state, require_complete, set_best
from studio.catalog import (
    model_catalog,
    model_metadata,
    transformer_catalog,
)
from studio.comparison import compare
from studio.dashboard.api import router as dashboard_router
from studio.dashboard.worker import lifespan as dashboard_lifespan
from studio.datascripts.api import router as datascript_router
from studio.dataset_api import router as dataset_router
from studio.db import Record, insert, session, update
from studio.deletion import delete_record as delete_workspace_record
from studio.etl_api import router as etl_router
from studio.etls import ETL_JOBS, project_sources, public_job
from studio.holdout import attach_test_dataset
from studio.hpo import hpo_launches, submit_hpo
from studio.importance import importance_history, submit_importance
from studio.jobs import (
    normalize_training_controls,
    submit_baselines,
    submit_experiment,
    submit_multi_run,
    submit_preview,
)
from studio.knowledge_api import router as knowledge_router
from studio.laboratories import create_laboratory, dataset_names
from studio.metrics import METRIC_CATALOG
from studio.native_lab import empty_results
from studio.notebook_access import separate_notebook_origin
from studio.pipelines.api import router as pipelines_router
from studio.project_datasets import version_summary
from studio.project_environments import environment as project_environment
from studio.project_files import router as files_router
from studio.python_notebook_api import router as python_notebook_router
from studio.records import records, require
from studio.resource_copies import router as copies_router
from studio.schemas import (
    BaseExperimentsInput,
    BestExperimentInput,
    ComparisonInput,
    DraftInput,
    ExperimentBatchInput,
    FeatureImportanceInput,
    HpoInput,
    LaboratoryInput,
    MultiRunInput,
    PipelineInput,
    ProjectInput,
    TestDatasetInput,
    TestEvaluationInput,
)
from studio.serialization import json_safe
from studio.target import target_catalog
from studio.validation import VALIDATION_CATALOG

app = FastAPI(
    lifespan=dashboard_lifespan,
    title='EmpiricML Studio',
    version='1.0.0',
    openapi_url='/api/v1/openapi.json',
    docs_url='/api/v1/docs',
)
app.middleware('http')(separate_notebook_origin)
PREFIX = '/api/v1'

app.include_router(pipelines_router)
app.include_router(copies_router)
app.include_router(dataset_router)
app.include_router(dashboard_router)
app.include_router(knowledge_router)
app.include_router(python_notebook_router)
app.include_router(etl_router)
app.include_router(datascript_router)

app.include_router(files_router)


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
        'targetTransforms': target_catalog(),
        'models': model_catalog(problem),
        'baselines': baseline_catalog(problem),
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
                        **dataset_names(db, lab.data),
                        **best_state(lab.data),
                        'results': lab.data.get('results', empty_results(lab.data)),
                        'experiments': [
                            r.data for r in records(db, 'experiment', lab.id)
                        ],
                    }
                )
            result.append(
                {
                    **project.data,
                    'laboratories': labs,
                    **project_sources(db, project.id),
                }
            )
        return result


@app.post(PREFIX + '/projects', status_code=201)
def create_project(body: ProjectInput):
    with session() as db:
        project = insert(db, 'project', body.model_dump())
        project_environment(db, project['id'])
        return {**project, 'laboratories': []}


@app.get(PREFIX + '/datasets')
def datasets():
    from studio.dataset_generations import logical_name, partitions

    with session() as db:
        latest = {
            r.data.get('currentVersionId'): any(
                p.get('rows', 0) for p in partitions(r.data)
            )
            for r in records(db, 'project-dataset')
        }
        return [
            {
                **version_summary(r),
                'name': logical_name(db, r.data),
                'latestVersion': r.id in latest,
                'hasNonemptyPartitions': latest.get(r.id, False),
            }
            for r in records(db, 'dataset')
        ]


@app.get(PREFIX + '/datasets/{identifier}')
def dataset_detail(identifier: str):
    with session() as db:
        return version_summary(require(db, identifier, 'dataset'))


@app.post(PREFIX + '/projects/{identifier}/laboratories', status_code=201)
def create_lab(identifier: str, body: LaboratoryInput):
    with session() as db:
        return create_laboratory(db, identifier, body)


@app.get(PREFIX + '/laboratories/{identifier}')
def laboratory_detail(identifier: str):
    with session() as db:
        return {
            **require(db, identifier, 'laboratory').data,
            **dataset_names(db, require(db, identifier, 'laboratory').data),
            **best_state(require(db, identifier, 'laboratory').data),
            'experiments': [r.data for r in records(db, 'experiment', identifier)],
        }


@app.get(PREFIX + '/laboratories/{identifier}/pipelines')
def pipelines(identifier: str):
    with session() as db:
        require(db, identifier, 'laboratory')
        return [r.data for r in records(db, 'pipeline', identifier)]


@app.post(PREFIX + '/laboratories/{identifier}/pipelines', status_code=201)
def save_pipeline(identifier: str, body: DraftInput):
    with session() as db:
        lab = require(db, identifier, 'laboratory').data
        normalize_training_controls(body.model_dump(), lab)
        return insert(db, 'pipeline', {'configuration': body.model_dump()}, identifier)


def edit_pipeline(identifier: str, body: DraftInput):
    with session() as db:
        record = require(db, identifier, 'pipeline')
        normalize_training_controls(
            body.model_dump(), require(db, record.parent_id, 'laboratory').data
        )
        update(record, configuration=body.model_dump())
        return record.data


@app.post(PREFIX + '/laboratories/{identifier}/experiments', status_code=202)
def start_experiment(identifier: str, body: PipelineInput):
    with session() as db:
        return submit_experiment(db, identifier, body)


@app.post(PREFIX + '/laboratories/{identifier}/previews', status_code=202)
def start_preview(identifier: str, body: PipelineInput):
    with session() as db:
        return submit_preview(db, identifier, body)


@app.get(PREFIX + '/jobs/{identifier}')
def job(identifier: str):
    with session() as db:
        record = require(db, identifier)
        if record.kind in ETL_JOBS:
            return public_job(record.data)
        if record.kind not in {
            'experiment',
            'preview',
            'feature-importance',
            'pipeline-run',
            'pipeline-preview',
            'feature-selection',
            'test-evaluation',
        }:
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
        require_complete(db, identifier, reference.id)
        require_complete(db, identifier, candidate.id)
        return json_safe(compare(reference.data, candidate.data, lab))


@app.delete(PREFIX + '/records/{identifier}', status_code=204)
def delete_record(identifier: str):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        delete_workspace_record(db, identifier)


@app.get(PREFIX + '/projects/{identifier}')
def project_detail(identifier: str):
    with session() as db:
        project = require(db, identifier, 'project')
        return {
            **project.data,
            **project_sources(db, identifier),
            'laboratories': [
                {**r.data, **best_state(r.data)}
                for r in records(db, 'laboratory', identifier)
            ],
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


@app.post(PREFIX + '/laboratories/{identifier}/base-experiments', status_code=202)
def start_baselines(identifier: str, body: BaseExperimentsInput):
    with session() as db:
        return submit_baselines(db, identifier, body)


@app.post(PREFIX + '/laboratories/{identifier}/multi-run-experiments', status_code=202)
def start_multi_run(identifier: str, body: MultiRunInput):
    with session() as db:
        return submit_multi_run(db, identifier, body)


@app.post(PREFIX + '/laboratories/{identifier}/hpo-experiments', status_code=202)
def start_hpo(identifier: str, body: HpoInput):
    with session() as db:
        return submit_hpo(db, identifier, body)


@app.get(PREFIX + '/laboratories/{identifier}/hpo-launches')
def search_history(identifier: str):
    with session() as db:
        return hpo_launches(db, identifier)


@app.post(PREFIX + '/laboratories/{identifier}/feature-importances', status_code=202)
def start_importance(identifier: str, body: FeatureImportanceInput):
    with session() as db:
        return submit_importance(db, identifier, body)


@app.get(PREFIX + '/laboratories/{identifier}/feature-importances')
def analysis_history(identifier: str, experimentId: str | None = None):
    with session() as db:
        return importance_history(db, identifier, experimentId)


@app.put(PREFIX + '/laboratories/{identifier}/test-dataset')
def attach_test(identifier: str, body: TestDatasetInput):
    with session() as db:
        dataset_id = body.datasetId
        if 'readMode' in body.model_fields_set and not body.datasetSelection:
            from studio.schemas import DatasetSelection

            version = require(db, dataset_id, 'dataset')
            body.datasetSelection = DatasetSelection(
                projectDatasetId=version.data['projectDatasetId'],
                readMode=body.readMode,
            )
        if body.datasetSelection:
            from studio.project_datasets import snapshot

            lab = require(db, identifier, 'laboratory')
            dataset_id = snapshot(db, lab.parent_id, body.datasetSelection)['id']
        return attach_test_dataset(db, identifier, dataset_id)


@app.post(PREFIX + '/laboratories/{identifier}/feature-selections', status_code=202)
def start_selection(identifier: str, body: FeatureImportanceInput):
    with session() as db:
        return submit_analysis(db, identifier, body, 'feature-selection')


@app.get(PREFIX + '/laboratories/{identifier}/feature-selections')
def selection_history(identifier: str, experimentId: str | None = None):
    with session() as db:
        return child_history(db, identifier, 'feature-selection', experimentId)


@app.post(PREFIX + '/laboratories/{identifier}/test-evaluations', status_code=202)
def start_test(identifier: str, body: TestEvaluationInput):
    with session() as db:
        return submit_analysis(db, identifier, body, 'test-evaluation')


@app.get(PREFIX + '/laboratories/{identifier}/test-evaluations')
def test_history(identifier: str):
    with session() as db:
        return child_history(db, identifier, 'test-evaluation')


@app.post(PREFIX + '/laboratories/{identifier}/experiment-batches', status_code=202)
def start_batch(identifier: str, body: ExperimentBatchInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return submit_batch(db, identifier, body)


@app.put(PREFIX + '/laboratories/{identifier}/best-experiment')
def designate_best(identifier: str, body: BestExperimentInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return set_best(db, identifier, body.experimentId)
