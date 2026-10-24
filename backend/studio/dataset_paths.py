"""Resolve immutable generated datasets and legacy UUID-named uploads consistently."""

from studio.db import DATA_DIR, Record, session


def dataset_path(dataset):
    if 'path' not in dataset and set(dataset) == {'id'}:
        with session() as db:
            record = db.get(Record, dataset['id'])
            if record:
                dataset = record.data
    relative = dataset.get('path') or f'datasets/{dataset["id"]}.parquet'
    path = (DATA_DIR / relative).resolve()
    if not path.is_relative_to(DATA_DIR.resolve()):
        raise ValueError('Invalid dataset path')
    return path


def validate_dataset_project(dataset, project_id):
    if dataset.get('projectId') not in {None, project_id}:
        raise ValueError('Generated dataset belongs to another project')
    if dataset.get('rows') == 0:
        raise ValueError('An empty dataset cannot be used by a laboratory')
