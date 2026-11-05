"""Project-scoped Jupyter ContentsManager backed by Studio revisioned notebooks."""

import hashlib
import os
from datetime import datetime, timezone

import nbformat
from fastapi import HTTPException
from jupyter_server.services.contents.checkpoints import Checkpoints
from jupyter_server.services.contents.manager import ContentsManager
from studio import python_notebooks as notebooks
from studio.db import session
from studio.records import records, require
from tornado.web import HTTPError
from traitlets import Type


def project_id():
    return os.environ['STUDIO_PROJECT_ID']


def owned(db, path):
    parts = path.strip('/').split('/')
    if len(parts) != 2 or not parts[1].endswith('.ipynb'):
        raise HTTPError(404, 'Notebook not found')
    record = require(db, parts[0], notebooks.KIND)
    if record.parent_id != project_id() or parts[1] != record.data['title'] + '.ipynb':
        raise HTTPError(404, 'Notebook not found')
    return record


def model(record, content=True, manager=None):
    data = record.data
    result = {
        'studioRevision': data['revision'],
        'name': data['title'] + '.ipynb',
        'path': record.id + '/' + data['title'] + '.ipynb',
        'type': 'notebook',
        'writable': True,
        'created': datetime.fromisoformat(data['createdAt']),
        'last_modified': datetime.fromisoformat(data['updatedAt']),
        'mimetype': None,
        'format': 'json' if content else None,
        'content': None,
        'hash': hashlib.sha256(notebooks.content_path(record).read_bytes()).hexdigest(),
        'hash_algorithm': 'sha256',
    }
    if content:
        document = nbformat.from_dict(notebooks.read(record))
        if manager:
            manager.mark_trusted_cells(document, result['path'])
        document.metadata['studio_revision'] = data['revision']
        result['content'] = document
    return result


class StudioCheckpoints(Checkpoints):
    """Immutable revision files already preserve every successful save."""

    def create_checkpoint(self, contents_mgr, path):
        return {'id': 'saved', 'last_modified': datetime.now(timezone.utc)}

    def list_checkpoints(self, path):
        return []

    def delete_checkpoint(self, checkpoint_id, path):
        pass

    def rename_checkpoint(self, checkpoint_id, old_path, new_path):
        pass


class StudioContentsManager(ContentsManager):
    checkpoints_class = Type(StudioCheckpoints, klass=Checkpoints, config=True)

    def get(self, path, content=True, **kwargs):
        path = path.strip('/')
        try:
            with session() as db:
                if not path:
                    return {
                        'name': '',
                        'path': '',
                        'type': 'directory',
                        'writable': False,
                        'created': datetime.now(timezone.utc),
                        'last_modified': datetime.now(timezone.utc),
                        'hash': None,
                        'hash_algorithm': None,
                        'mimetype': None,
                        'format': 'json',
                        'content': [
                            model(r, False)
                            for r in records(db, notebooks.KIND, project_id())
                        ]
                        if content
                        else None,
                    }
                return model(owned(db, path), content, self)
        except HTTPException as error:
            raise HTTPError(error.status_code, error.detail) from error

    def save(self, model, path):
        if model.get('type') != 'notebook':
            raise HTTPError(400, 'Only Python notebooks can be saved')
        try:
            document = nbformat.from_dict(notebooks.validate_document(model['content']))
            nbformat.validate(document)
            revision = document.metadata.pop('studio_revision', None)
            with session() as db:
                record = owned(db, path)
                notebooks.save(db, record.id, revision, {'document': document})
            self.check_and_sign(document, path)
            return self.get(path, content=False)
        except (ValueError, nbformat.ValidationError) as error:
            raise HTTPError(400, str(error)) from error
        except HTTPException as error:
            raise HTTPError(error.status_code, error.detail) from error

    def rename_file(self, old_path, new_path):
        with session() as db:
            record = owned(db, old_path)
            parts = new_path.split('/')
            if (
                len(parts) != 2
                or parts[0] != record.id
                or not parts[1].endswith('.ipynb')
            ):
                raise HTTPError(400, 'Move notebooks through Studio')
            title = parts[1][:-6]
            if not title or len(title) > 240:
                raise HTTPError(400, 'Invalid notebook title')
            notebooks.save(db, record.id, record.data['revision'], {'title': title})

    def delete_file(self, path):
        with session() as db:
            record = owned(db, path)
            notebooks.delete(db, record.id)

    def get_kernel_path(self, path, model=None):
        # Jupyter starts sessions at a temporary UUID path before publishing the title.
        with session() as db:
            record = require(db, path.strip('/').split('/')[0], notebooks.KIND)
            if record.parent_id != project_id():
                raise HTTPError(404, 'Notebook not found')
            return record.id + '/' + record.data['title'] + '.ipynb'

    def file_exists(self, path):
        try:
            return self.get(path, content=True)['type'] == 'notebook'
        except HTTPError:
            return False

    def dir_exists(self, path):
        return path == ''

    def is_hidden(self, path):
        return False

    def new_untitled(self, path='', type='notebook', ext=''):
        if type != 'notebook':
            raise HTTPError(400, 'Only Python notebooks can be created')
        with session() as db:
            result = notebooks.create(db, project_id(), 'Untitled')
        return self.get(result['id'] + '/Untitled.ipynb')

    def copy(self, from_path, to_path=None):
        with session() as db:
            record = owned(db, from_path)
            result = notebooks.create(
                db,
                project_id(),
                record.data['title'][:230] + ' · Copia',
                notebooks.read(record),
            )
        return self.get(result['id'] + '/' + result['title'] + '.ipynb')
