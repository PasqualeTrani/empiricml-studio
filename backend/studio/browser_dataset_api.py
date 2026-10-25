"""Receive only a selected file, then queue ordinary Dataset materialization."""

import json

from fastapi import APIRouter, File, Form, UploadFile
from sqlalchemy import text
from studio.browser_inputs import browser_connector, staged_input
from studio.db import session
from studio.etls import public_job
from studio.project_datasets import (
    DatasetInput,
    dataset_summary,
    refresh_dataset,
    save_dataset,
)
from studio.records import require

router = APIRouter(prefix='/api/v1')


@router.post('/projects/{identifier}/datasets/local', status_code=201)
def create_local_dataset(
    identifier: str, configuration: str = Form(...), file: UploadFile = File(...)
):
    body = DatasetInput.model_validate_json(configuration)
    with staged_input(file) as path, session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        data = save_dataset(db, identifier, body)
        db.flush()
        refresh_dataset(db, data['id'], local_input=path)
        db.flush()
        return dataset_summary(db, require(db, data['id']))


@router.post('/project-datasets/{identifier}/refreshes/local', status_code=202)
def refresh_local_dataset(
    identifier: str, source: str = Form(...), file: UploadFile = File(...)
):
    selected = json.loads(source)
    with staged_input(file) as path, session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        dataset = require(db, identifier, 'project-dataset')
        if selected != dataset.data['source']:
            raise ValueError('Dataset source changed; reload before refreshing')
        connector = require(db, selected.get('connectorId'), 'connector')
        if not browser_connector(connector.data):
            raise ValueError('This connector does not read files from the browser')
        return public_job(refresh_dataset(db, identifier, local_input=path))
