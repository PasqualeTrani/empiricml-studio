"""Immutable model selections and inference that preserves the ETL input exactly."""

from copy import deepcopy

import polars as pl
from studio.db import DATA_DIR
from studio.etl_catalog import parameters
from studio.records import require


def selection(db, project_id, pipeline_id):
    pipeline = require(db, pipeline_id, 'trained-pipeline')
    if pipeline.parent_id != project_id:
        raise ValueError('Pipeline belongs to another project')
    identifier = pipeline.data.get('latestSuccessfulRunId')
    if not identifier:
        raise ValueError('Pipeline has no successful training run')
    run = require(db, identifier, 'pipeline-run')
    if run.parent_id != pipeline.id or run.data['status'] != 'completed':
        raise ValueError('Successful pipeline training is unavailable')
    result = run.data.get('result') or {}
    artifact = result.get('artifact')
    if not artifact or not (DATA_DIR / artifact).is_file():
        raise ValueError('Pipeline artifact is missing')
    return deepcopy(
        {
            'pipelineId': pipeline.id,
            'runId': run.id,
            'artifact': artifact,
            'configuration': run.data['configuration'],
            'problem': run.data['problem'],
            'targetVariable': run.data['targetVariable'],
            'classes': result.get('classes'),
            'libraries': result.get('libraries', {}),
        }
    )


def snapshot_models(db, project_id, definition, target):
    from studio.etl_graph import graph_order

    order, _, _ = graph_order(definition, target)
    return {
        node['id']: selection(db, project_id, node['parameters']['pipelineId'])
        for node in definition['nodes']
        if node['id'] in order and node['operation'] == 'pipeline'
    }


def prediction_column(values, schema):
    from studio.row_identity import ROW_ID

    name = values.get('predictionColumn')
    if not isinstance(name, str) or not name.strip():
        raise ValueError('predictionColumn: provide a nonempty column name')
    if name == ROW_ID or name.startswith('__studio_'):
        raise ValueError('predictionColumn: reserved column name')
    if name in schema:
        raise ValueError(f'predictionColumn: column already exists: {name}')
    if ROW_ID in schema:
        raise ValueError('Input contains a reserved row identifier')
    return name


def output_schema(frame, values):
    values = parameters('pipeline', values)
    name = prediction_column(values, frame.collect_schema())
    return frame.with_columns(pl.lit(None, dtype=pl.Float64).alias(name))


def infer(frame, values, selected):
    values = parameters('pipeline', values)
    name = prediction_column(values, frame.collect_schema())
    artifact = load_artifact(selected)
    # Materializing here prevents downstream slice/filter/projection pushdown from
    # changing the context seen by ordered or full-input trained transformations.
    original = frame.collect()
    if original.is_empty():
        return original.with_columns(pl.Series(name, [], dtype=pl.Float64)).lazy()
    from studio.row_identity import ROW_ID

    predictions = artifact['estimator'].predict(original.with_row_index(ROW_ID).lazy())
    column = pl.Series(name, predictions, dtype=pl.Float64)
    if len(column) != original.height:
        raise ValueError('Pipeline predictions changed the row count')
    return original.with_columns(column).lazy()


def load_artifact(selected):
    from importlib.metadata import version

    import joblib

    if not selected:
        raise ValueError('Pipeline model was not pinned at submission')
    path = DATA_DIR / selected['artifact']
    if not path.is_file():
        raise ValueError('Pipeline artifact is missing')
    for library, expected in selected['libraries'].items():
        if version(library) != expected:
            raise ValueError(f'Pipeline artifact is incompatible with {library}')
    artifact = joblib.load(path)
    if artifact['configuration'] != selected['configuration']:
        raise ValueError(
            'Pipeline artifact configuration does not match the accepted training'
        )
    for key in ('problem', 'targetVariable'):
        if artifact['estimator'].lab[key] != selected[key]:
            raise ValueError(
                f'Pipeline artifact {key} does not match the accepted training'
            )
    from studio.serialization import json_safe

    if json_safe(artifact['classes']) != selected['classes']:
        raise ValueError('Pipeline artifact classes do not match the accepted training')
    return artifact
