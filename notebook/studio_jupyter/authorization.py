"""Authorize one-use launches and project-scoped browser requests."""

import time
from urllib.parse import quote

from fastapi import HTTPException
from studio.db import session
from studio.notebook_access import same_origin, sign, verify
from studio.records import require
from tornado.web import HTTPError, RequestHandler

from studio_jupyter.project_servers import project_server

USED_GRANTS = {}


class Launch(RequestHandler):
    async def get(self):
        try:
            grant = verify(self.get_argument('ticket'))
            nonce = grant['nonce']
            if nonce in USED_GRANTS:
                raise ValueError('Launch grant was already used')
            USED_GRANTS[nonce] = grant['expires']
            for key, expiry in list(USED_GRANTS.items()):
                if expiry < time.time():
                    del USED_GRANTS[key]
            with session() as db:
                notebook = require(db, grant['notebook'], 'python-notebook')
                if notebook.parent_id != grant['project']:
                    raise ValueError('Notebook belongs to another project')
                path = (
                    notebook.id
                    + '/'
                    + quote(notebook.data['title'] + '.ipynb', safe='')
                )
            await project_server(grant['project'], grant['origin'])
            self.set_cookie(
                'studio_project',
                sign({**grant, 'expires': time.time() + 43200}),
                path=f'/p/{grant["project"]}/',
                httponly=True,
                secure=self.request.protocol == 'https',
                samesite='None' if self.request.protocol == 'https' else 'Lax',
            )
            self.set_header('Cache-Control', 'no-store')
            self.set_header('Referrer-Policy', 'no-referrer')
            self.redirect(f'/p/{grant["project"]}/notebooks/{path}')
        except ValueError as error:
            raise HTTPError(403, str(error)) from error
        except HTTPException as error:
            raise HTTPError(error.status_code, error.detail) from error


class ProjectAuthorization:
    def authorize(self, project):
        try:
            grant = verify(self.get_cookie('studio_project', ''))
            if grant['project'] != project:
                raise ValueError('Project authorization required')
            origin = self.request.headers.get('Origin')
            if origin and not same_origin(
                self.request.headers, self.request.protocol, self.request.host, origin
            ):
                raise ValueError('Cross-origin notebook API access is forbidden')
            if self.request.headers.get(
                'Sec-Fetch-Site'
            ) == 'cross-site' and self.request.headers.get('Sec-Fetch-Dest') not in {
                'iframe',
                'document',
            }:
                raise ValueError('Cross-site notebook API access is forbidden')
            with session() as db:
                require(db, project, 'project')
            return grant
        except ValueError as error:
            raise HTTPError(403, str(error)) from error
        except HTTPException as error:
            raise HTTPError(error.status_code, error.detail) from error
