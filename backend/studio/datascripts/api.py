"""Datascript authoring, validation and manual run endpoints."""

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import text
from studio.datascripts import storage
from studio.datascripts.templates import generate
from studio.datascripts.validation import inspect_code
from studio.db import session
from studio.etls import public_job
from studio.records import records, require

router = APIRouter(prefix='/api/v1')


@router.get('/projects/{identifier}/datascripts')
def collection(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [storage.summary(r) for r in records(db, 'datascript', identifier)]


@router.post('/projects/{identifier}/datascripts', status_code=201)
def create(identifier: str, body: storage.DatascriptInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return storage.save(db, identifier, body)


@router.get('/datascripts/{identifier}')
def detail(identifier: str):
    with session() as db:
        return require(db, identifier, 'datascript').data


@router.put('/datascripts/{identifier}')
def save(identifier: str, body: storage.DatascriptUpdate):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = require(db, identifier, 'datascript')
        return storage.save(db, record.parent_id, body, record)


class CodeInput(BaseModel):
    code: str = Field(max_length=65536)


@router.post('/datascript-code/validate')
def validate(body: CodeInput):
    return inspect_code(body.code)


@router.post('/projects/{identifier}/datascript-template')
def template(identifier: str, body: dict):
    with session() as db:
        require(db, identifier, 'project')
        return generate(db, identifier, body)


@router.post('/datascripts/{identifier}/runs', status_code=202)
def run(identifier: str, body: storage.Submission):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return public_job(storage.submit(db, identifier, body.revision))


@router.get('/datascripts/{identifier}/runs')
def runs(identifier: str):
    with session() as db:
        require(db, identifier, 'datascript')
        return [
            storage.run_summary(r) for r in records(db, 'datascript-run', identifier)
        ]


@router.get('/datascript-runs/{identifier}')
def run_detail(identifier: str):
    with session() as db:
        record = require(db, identifier, 'datascript-run')
        return {**public_job(record.data), 'code': record.data['configuration']['code']}
