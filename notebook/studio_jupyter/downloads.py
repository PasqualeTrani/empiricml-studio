"""Native Jupyter downloads use the same immutable notebook revision as Studio."""

from urllib.parse import quote

from fastapi import HTTPException
from studio import python_notebooks
from studio.db import session
from studio.records import require
from tornado.web import HTTPError


def download(handler, project, path):
    parts = path.removeprefix('files/').split('/')
    if len(parts) != 2:
        raise HTTPError(404)
    try:
        with session() as db:
            record = require(db, parts[0], 'python-notebook')
            filename = record.data['title'] + '.ipynb'
            if record.parent_id != project or parts[1] != filename:
                raise HTTPError(404)
            content = python_notebooks.content_path(record).read_bytes()
        handler.set_header('Content-Type', 'application/x-ipynb+json')
        handler.set_header('Cache-Control', 'no-store')
        handler.set_header(
            'Content-Disposition',
            "attachment; filename*=UTF-8''" + quote(filename, safe=''),
        )
        handler.finish(content)
    except HTTPException as error:
        raise HTTPError(error.status_code, error.detail) from error
