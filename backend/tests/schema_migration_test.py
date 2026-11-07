"""Migration removes all EDA generations atomically while preserving other resources."""

import importlib.util
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, insert, select
from studio.db import Base, Record


def migration():
    spec = importlib.util.spec_from_file_location(
        'schema_migration',
        Path(__file__).parents[1] / 'migrations/versions/002_schema_images.py',
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_migration_revision_geometry_and_resource_scope():
    module = migration()
    engine = create_engine('sqlite://')
    Base.metadata.create_all(engine)
    shape = {
        'id': 'chart',
        'kind': 'chart',
        'x': 10,
        'y': 20,
        'width': 300,
        'height': 200,
        'snapshotId': 'chart-resource',
    }
    definition = {
        'version': 2,
        'shapes': [shape, {**shape, 'id': 'text', 'kind': 'text', 'snapshotId': None}],
        'connections': [
            {
                'id': 'arrow',
                'start': {'shapeId': 'chart', 'port': 'right'},
                'end': {'shapeId': 'chart', 'port': 'top'},
                'control': {'x': 5, 'y': 8},
            }
        ],
    }
    with engine.begin() as db:
        db.execute(
            insert(Record),
            [
                {
                    'id': 'diagram',
                    'kind': 'diagram',
                    'data': {'revision': 7, 'definition': definition},
                }
            ],
        )
        for kind in [*module.EDA_KINDS, 'document', 'python-notebook', 'dataset']:
            db.execute(
                insert(Record), {'id': kind, 'kind': kind, 'data': {'preserved': True}}
            )
        with Operations.context(MigrationContext.configure(db)):
            module.upgrade()
    with engine.connect() as db:
        rows = {row.id: row.data for row in db.execute(select(Record))}
    assert not set(module.EDA_KINDS) & rows.keys()
    assert (
        rows['document']
        == rows['dataset']
        == rows['python-notebook']
        == {'preserved': True}
    )
    assert rows['diagram']['revision'] == 8
    cleaned = rows['diagram']['definition']
    assert cleaned['version'] == 3
    assert [shape['id'] for shape in cleaned['shapes']] == ['text']
    assert cleaned['connections'][0]['start'] == {'x': 310, 'y': 120}
    assert cleaned['connections'][0]['end'] == {'x': 160, 'y': 20}
    assert 'schema-eda-cleanup' in rows
    with pytest.raises(RuntimeError, match='backup'):
        module.downgrade()


def test_cleanup_retries_after_commit(monkeypatch, tmp_path):
    from studio import storage_cleanup
    from studio.db import session

    monkeypatch.setattr(storage_cleanup, 'DATA_DIR', tmp_path)
    with session() as db:
        db.merge(
            Record(
                id='schema-eda-cleanup',
                kind='storage-cleanup',
                data={'jobIds': ['retired']},
            )
        )
    for name in [
        'notebooks',
        'notebook-query-cache',
        'notebook-jobs',
        'python-notebooks',
    ]:
        (tmp_path / name).mkdir()
    for identifier in ['retired', 'ordinary']:
        (tmp_path / 'etl-jobs' / identifier).mkdir(parents=True)
    original = storage_cleanup.shutil.rmtree

    def interrupted(path):
        if path.name == 'notebook-query-cache':
            raise OSError('Interrupted')
        original(path)

    monkeypatch.setattr(storage_cleanup.shutil, 'rmtree', interrupted)
    with pytest.raises(OSError):
        storage_cleanup.main()
    with session() as db:
        assert db.get(Record, 'schema-eda-cleanup') is not None
    monkeypatch.setattr(storage_cleanup.shutil, 'rmtree', original)
    storage_cleanup.main()
    storage_cleanup.main()
    assert (tmp_path / 'python-notebooks').exists()
    assert not (tmp_path / 'notebook-query-cache').exists()
    assert not (tmp_path / 'etl-jobs' / 'retired').exists()
    assert (tmp_path / 'etl-jobs' / 'ordinary').exists()
