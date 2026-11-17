"""Revisioned notebook storage stays independent from diagrams and workspace polling."""

import pytest
from fastapi import HTTPException
from studio import python_notebooks as notebooks
from studio.db import Base, engine, insert, session
from studio.records import require


@pytest.fixture
def project():
    Base.metadata.create_all(engine)
    with session() as db:
        return insert(db, 'project', {'name': 'Python notebook tests'})['id']


def document(source='value = 42'):
    return {
        'nbformat': 4,
        'nbformat_minor': 5,
        'metadata': {},
        'cells': [
            {
                'id': 'cell-1',
                'cell_type': 'code',
                'source': source,
                'metadata': {},
                'outputs': [],
                'execution_count': None,
            }
        ],
    }


def test_standard_document_roundtrip_and_summary_only(project):
    with session() as db:
        created = notebooks.create(db, project, 'Analysis', document())
    with session() as db:
        record = require(db, created['id'])
        assert notebooks.read(record)['cells'][0]['source'] == 'value = 42'
        assert notebooks.content_path(record).suffix == '.ipynb'
        assert 'contentPath' not in notebooks.collection(db, project)[0]
        assert 'cells' not in notebooks.collection(db, project)[0]
        original_path = notebooks.content_path(record)
        assert (
            notebooks.collection(db, project)[0]['sizeBytes']
            == original_path.stat().st_size
        )
        result = notebooks.save(db, record.id, 1, {'document': document('value = 43')})
        assert result['revision'] == 2
    with session() as db:
        current = require(db, created['id'])
        assert original_path.exists()
        assert (
            notebooks.collection(db, project)[0]['sizeBytes']
            == notebooks.content_path(current).stat().st_size
        )
        with pytest.raises(HTTPException) as conflict:
            notebooks.save(db, created['id'], 1, {'document': document('stale')})
        assert conflict.value.status_code == 409
        assert (
            notebooks.read(require(db, created['id']))['cells'][0]['source']
            == 'value = 43'
        )


def test_copy_has_independent_content_and_rename_preserves_output(project):
    original = document()
    original['cells'][0]['outputs'] = [
        {'output_type': 'stream', 'name': 'stdout', 'text': '42'}
    ]
    with session() as db:
        first = notebooks.create(db, project, 'First', original)
        source = require(db, first['id'])
        copy = notebooks.create(db, project, 'Copy', notebooks.read(source))
        assert source.data['contentPath'] != require(db, copy['id']).data['contentPath']
    with session() as db:
        notebooks.save(db, first['id'], 1, {'title': 'Renamed'})
    with session() as db:
        assert (
            notebooks.read(require(db, first['id']))['cells'][0]['outputs']
            == original['cells'][0]['outputs']
        )
        assert require(db, copy['id']).data['title'] == 'Copy'


@pytest.mark.parametrize(
    'invalid',
    [
        {'nbformat': 3},
        {**document(), 'metadata': {'language_info': None}},
        {**document(), 'metadata': {'kernelspec': {'language': 1}}},
        {**document(), 'nbformat_minor': -1},
        {**document(), 'cells': [{'cell_type': 'raw', 'metadata': {}, 'source': ''}]},
        {**document(), 'metadata': {'language_info': {'name': 'julia'}}},
        {**document(), 'cells': [{'cell_type': 'code', 'metadata': {}, 'source': 3}]},
    ],
)
def test_rejects_unsupported_imports(invalid):
    with pytest.raises(ValueError):
        notebooks.validate_document(invalid)


def test_failed_publication_keeps_committed_pointer(project, monkeypatch):
    with session() as db:
        created = notebooks.create(db, project, 'Analysis', document())

    def fail(*args):
        raise OSError('No space left on device')

    monkeypatch.setattr(notebooks.os, 'replace', fail)
    with pytest.raises(OSError), session() as db:
        notebooks.save(db, created['id'], 1, {'document': document('lost')})
    with session() as db:
        assert require(db, created['id']).data['revision'] == 1
        assert (
            notebooks.read(require(db, created['id']))['cells'][0]['source']
            == 'value = 42'
        )


def test_disk_reserve_rejects_save_without_changing_revision(project, monkeypatch):
    with session() as db:
        created = notebooks.create(db, project, 'Analysis', document())
    monkeypatch.setenv('STUDIO_NOTEBOOK_MIN_FREE_BYTES', str(2**63))
    with pytest.raises(ValueError, match='Insufficient disk space'), session() as db:
        notebooks.save(db, created['id'], 1, {'document': document('lost')})
    with session() as db:
        assert require(db, created['id']).data['revision'] == 1
