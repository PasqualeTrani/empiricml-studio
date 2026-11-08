"""Persistent records shared by the API, scheduler and role-owned workers."""

import os
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy import JSON, String, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

DATA_DIR = Path(os.environ.get('DATA_DIR', '/data'))
DATA_DIR.mkdir(parents=True, exist_ok=True)
engine = create_engine(
    f'sqlite:///{DATA_DIR}/studio.sqlite', connect_args={'timeout': 30}
)


@event.listens_for(engine, 'connect')
def configure_sqlite(connection, _):
    connection.execute('PRAGMA journal_mode=WAL')
    connection.execute('PRAGMA foreign_keys=ON')


class Base(DeclarativeBase):
    pass


class Record(Base):
    __tablename__ = 'records'
    id: Mapped[str] = mapped_column(String, primary_key=True)
    kind: Mapped[str] = mapped_column(String, index=True)
    parent_id: Mapped[str | None] = mapped_column(String, index=True)
    data: Mapped[dict] = mapped_column(JSON)


@contextmanager
def session():
    with Session(engine) as db:
        with db.begin():
            yield db


def now():
    return datetime.now(timezone.utc).isoformat()


def insert(db, kind, data, parent_id=None):
    return insert_record(
        db, Record(id=uuid4().hex, kind=kind, parent_id=parent_id, data=data)
    )


def insert_record(db, record):
    record.data = {
        **record.data,
        'id': record.id,
        'createdAt': now(),
        'updatedAt': now(),
    }
    db.add(record)
    return record.data


def update(record, **values):
    record.data = {**record.data, **values, 'updatedAt': now()}
