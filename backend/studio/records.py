"""Record lookup shared by workspace API operations."""

from fastapi import HTTPException
from sqlalchemy import select
from studio.db import Record


def require(db, identifier, kind=None):
    record = db.get(Record, identifier)
    if record is None or (kind and record.kind != kind):
        raise HTTPException(404, 'Record not found')
    return record


def records(db, kind, parent=None):
    query = select(Record).where(Record.kind == kind)
    if parent:
        query = query.where(Record.parent_id == parent)
    return list(db.scalars(query))
