"""Recursive provenance protection and retryable, post-commit snapshot removal."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import text
from studio.dataset_paths import dataset_path
from studio.db import Record, insert_record, session, update
from studio.records import records, require
from studio.snapshot_protections import protections

LEASE_SECONDS = 300


def utc_now():
    return datetime.now(timezone.utc)


def lease(db, versions, identifier=None, clock=None):
    clock = clock or utc_now()
    existing = require(db, identifier, 'snapshot-lease') if identifier else None
    if existing and datetime.fromisoformat(existing.data['expiresAt']) <= clock:
        raise HTTPException(
            409, 'Snapshot protection expired; explicitly refresh the session'
        )
    for version in versions:
        require(db, version, 'dataset')
    values = {
        'versions': versions,
        'expiresAt': (clock + timedelta(seconds=LEASE_SECONDS)).isoformat(),
    }
    if existing:
        update(existing, **values)
        return existing.data
    return insert_record(db, Record(id=uuid4().hex, kind='snapshot-lease', data=values))


def cleanup_versions():
    # Deletion tombstones commit before filesystem changes; retries are idempotent.
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        mark_obsolete(db)
        expire_leases(db)
    with session() as db:
        pending = [(r.id, r.data['version']) for r in records(db, 'snapshot-cleanup')]
    for identifier, version in pending:
        path = dataset_path(version)
        path.unlink(missing_ok=True)
        with session() as db:
            record = db.get(Record, identifier)
            if record:
                db.delete(record)


def mark_obsolete(db):
    protected = protections(db)
    for dataset in records(db, 'project-dataset'):
        if dataset.data.get('versioningEnabled', True):
            continue
        for version in records(db, 'dataset', dataset.id):
            if version.id not in protected:
                insert_record(
                    db,
                    Record(
                        id='cleanup:' + version.id,
                        kind='snapshot-cleanup',
                        data={'version': version.data},
                    ),
                )
                db.delete(version)


def expire_leases(db):
    for item in records(db, 'snapshot-lease'):
        if datetime.fromisoformat(item.data['expiresAt']) <= utc_now():
            # Keep expiry tombstones until explicit close so reconnect cannot silently repin.
            if utc_now() - datetime.fromisoformat(item.data['expiresAt']) > timedelta(
                days=1
            ):
                db.delete(item)
