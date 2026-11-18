"""Laboratory validation and creation within the caller's transaction."""

from studio.dataset_generations import logical_name
from studio.dataset_paths import validate_dataset_project
from studio.db import insert
from studio.holdout import test_dataset_values
from studio.metrics import CLASSIFICATION, REGRESSION
from studio.native_lab import empty_results
from studio.records import require
from studio.training import read_dataset
from studio.validation import splits


def create_laboratory(db, project_id, body):
    require(db, project_id, 'project')
    dataset, lab = selected_inputs(db, project_id, body)
    validate_dataset_project(dataset, project_id)
    columns = {c['name'] for c in dataset['columns']}
    for name in [body.targetVariable, body.groupColumn, body.dateColumn]:
        if name is not None and name not in columns:
            raise ValueError(f'Column does not exist: {name}')
    allowed = REGRESSION if body.problem == 'regression' else CLASSIFICATION
    if not set(body.metrics) <= allowed or len(set(body.metrics)) != len(body.metrics):
        raise ValueError('Select unique metrics applicable to the problem')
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
    if lab['testDatasetId']:
        lab.update(test_dataset_values(db, lab, lab['testDatasetId']))
    lab['partitionCount'] = len(splits(frame, lab))
    return {
        **insert(
            db,
            'laboratory',
            {
                **lab,
                'projectId': project_id,
                'datasetName': logical_name(db, dataset),
                'datasetRows': dataset['rows'],
                'datasetFeatures': len(columns),
                'results': empty_results(lab),
                'checkpoint': None,
                'bestExperimentId': None,
                'bestRevision': 0,
                'comparisonDetail': 'Test di permutazione'
                if body.comparisonMode == 'statistical'
                else 'Soglia percentuale',
            },
            project_id,
        ),
        'experiments': [],
    }


def selected_inputs(db, project_id, body):
    from studio.project_datasets import snapshot

    dataset = (
        snapshot(db, project_id, body.datasetSelection)
        if body.datasetSelection
        else require(db, body.datasetId, 'dataset').data
    )
    lab = {**body.model_dump(), 'projectId': project_id, 'datasetId': dataset['id']}
    if body.testDatasetSelection:
        lab['testDatasetId'] = snapshot(db, project_id, body.testDatasetSelection)['id']
    return dataset, lab


def dataset_names(db, lab):
    values = {}
    for identifier, label in [
        ('datasetId', 'datasetName'),
        ('testDatasetId', 'testDatasetName'),
    ]:
        if lab.get(identifier):
            values[label] = logical_name(
                db, require(db, lab[identifier], 'dataset').data
            )
    return values
