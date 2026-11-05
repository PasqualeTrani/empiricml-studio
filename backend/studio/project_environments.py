"""Asynchronous project environment requests; only the manager installs packages."""

import re

from fastapi import HTTPException
from studio.db import Record, insert_record, now, update
from studio.records import require

NAME = re.compile(r'[A-Za-z0-9](?:[A-Za-z0-9._-]{0,99})\Z')
VERSION = re.compile(r'[0-9][A-Za-z0-9.!+_-]{0,79}\Z')
PROTECTED = {'empiricml', 'ipykernel', 'pip', 'python', 'studio-data', 'polars'}


def environment(db, project_id):
    require(db, project_id, 'project')
    identifier = f'python-environment-{project_id}'
    record = db.get(Record, identifier)
    if record is None:
        insert_record(
            db,
            Record(
                id=identifier,
                kind='project-environment',
                parent_id=project_id,
                data={
                    'projectId': project_id,
                    'activeVersion': None,
                    'packages': [],
                    'requestedPackages': [],
                    'operation': {
                        'id': now(),
                        'status': 'queued',
                        'kind': 'prepare',
                        'error': None,
                    },
                },
            ),
        )
        db.flush()
        record = db.get(Record, identifier)
    return record


def request_operation(db, project_id, kind, package=None):
    package = package or {}
    name, version = package.get('name'), package.get('version')
    record = environment(db, project_id)
    if record.data['operation']['status'] in {
        'queued',
        'running',
        'awaiting-confirmation',
        'approved',
    }:
        raise HTTPException(409, 'An environment operation is already active')
    requested = list(record.data['requestedPackages']) if kind == 'install' else []
    if kind == 'install':
        if (
            not name
            or not NAME.fullmatch(name)
            or (version and not VERSION.fullmatch(version))
        ):
            raise ValueError(
                'Enter a package name and optional exact version, not a command, URL or path'
            )
        normalized = re.sub(r'[-_.]+', '-', name).lower()
        if normalized in PROTECTED:
            raise ValueError('This package belongs to the supported environment base')
        requested = [p for p in requested if p.split('==')[0] != normalized]
        requested.append(normalized + (f'=={version}' if version else ''))
    from uuid import uuid4

    update(
        record,
        operation={
            'id': uuid4().hex,
            'status': 'queued',
            'kind': kind,
            'error': None,
            'requestedPackages': requested,
        },
    )
    return record.data


def decide(db, project_id, operation_id, accept):
    record = environment(db, project_id)
    operation = record.data['operation']
    if (
        operation['id'] != operation_id
        or operation['status'] != 'awaiting-confirmation'
    ):
        raise HTTPException(
            409, 'Environment operation is no longer awaiting confirmation'
        )
    update(
        record, operation={**operation, 'status': 'approved' if accept else 'cancelled'}
    )
    return record.data
