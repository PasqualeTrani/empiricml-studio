"""Separate-origin gateway authorizing HTTP and WebSocket traffic per project."""

import asyncio
import json
import os
from urllib.parse import quote

from fastapi import HTTPException
from studio.db import session
from studio.notebook_access import same_origin
from studio.records import require
from tornado.httpclient import AsyncHTTPClient, HTTPRequest
from tornado.ioloop import IOLoop, PeriodicCallback
from tornado.web import Application, HTTPError, RequestHandler
from tornado.websocket import WebSocketClosedError, WebSocketHandler, websocket_connect

from studio_jupyter.authorization import Launch, ProjectAuthorization
from studio_jupyter.datasets import manifest
from studio_jupyter.downloads import download
from studio_jupyter.project_servers import cleanup_servers, project_server


class Proxy(ProjectAuthorization, RequestHandler):
    async def get(self, project, path):
        await self.forward(project, path)

    post = put = patch = delete = get

    async def forward(self, project, path):
        grant = self.authorize(project)
        if path.startswith('files/') and self.request.method == 'GET':
            return download(self, project, path)
        if path.startswith('studio/'):
            try:
                return self.integration(project, path, grant)
            except (ValueError, KeyError, TypeError) as error:
                raise HTTPError(400, str(error)) from error
            except HTTPException as error:
                raise HTTPError(error.status_code, error.detail) from error
        if path.startswith(
            (
                'api/terminals',
                'terminals/',
                'lab/api/extensions',
                'nbconvert/',
                'files/',
            )
        ):
            raise HTTPError(403, 'This capability is disabled in Studio')
        server = await project_server(project, grant['origin'])
        headers = {
            key: value
            for key, value in self.request.headers.items()
            if key.lower()
            not in {'cookie', 'host', 'connection', 'content-length', 'authorization'}
        }
        headers['Authorization'] = f'token {server["token"]}'
        # The gateway has already enforced browser origin and project scope.
        headers.pop('Origin', None)
        url = f'http://127.0.0.1:{server["port"]}{self.request.uri}'
        response = await AsyncHTTPClient(max_body_size=20 * 1024 * 1024).fetch(
            HTTPRequest(
                url,
                method=self.request.method,
                headers=headers,
                body=self.request.body
                if self.request.method in {'POST', 'PUT', 'PATCH'}
                else None,
                follow_redirects=False,
                request_timeout=120,
            ),
            raise_error=False,
        )
        self.set_status(response.code)
        # Tornado supplies text/html by default; proxies may retain that first value.
        self.clear_header('Content-Type')
        for key, value in response.headers.get_all():
            if key.lower() not in {
                'connection',
                'content-length',
                'transfer-encoding',
                'set-cookie',
                'content-encoding',
            }:
                self.add_header(key, value)
        self.set_header('Content-Security-Policy', f'frame-ancestors {grant["origin"]}')
        self.set_header('Referrer-Policy', 'no-referrer')
        self.finish(None if response.code in {204, 304} else response.body)

    def integration(self, project, path, grant):
        self.set_header('Cache-Control', 'no-store')
        if path == 'studio/copy' and self.request.method == 'POST':
            from studio import python_notebooks

            body = json.loads(self.request.body)
            identifier = body['path'].split('/')[0]
            with session() as db:
                record = require(db, identifier, 'python-notebook')
                if record.parent_id != project:
                    raise HTTPError(404)
                copied = python_notebooks.create(
                    db,
                    project,
                    body.get('title', record.data['title'][:230] + ' · Copia'),
                    body['document'],
                )
            return self.finish(
                {
                    'path': copied['id']
                    + '/'
                    + quote(copied['title'] + '.ipynb', safe='')
                }
            )
        if path == 'studio/context':
            with session() as db:
                name = require(db, project, 'project').data['name']
            return self.finish(
                {'projectId': project, 'name': name, 'parentOrigin': grant['origin']}
            )
        if path == 'studio/datasets':
            return self.finish({'datasets': manifest(project)[0]})
        if path.startswith('studio/timings/'):
            identifier = path.split('/')[-1]
            if not identifier.replace('-', '').isalnum():
                raise HTTPError(400, 'Invalid kernel identifier')
            from studio_jupyter.timings import snapshot

            return self.finish(snapshot(project, identifier))
        raise HTTPError(404)


class Channels(ProjectAuthorization, WebSocketHandler):
    upstream = None

    def check_origin(self, origin):
        return same_origin(
            self.request.headers, self.request.protocol, self.request.host, origin
        )

    def select_subprotocol(self, subprotocols):
        return (
            'v1.kernel.websocket.jupyter.org'
            if 'v1.kernel.websocket.jupyter.org' in subprotocols
            else None
        )

    async def open(self, project, path):
        grant = self.authorize(project)
        self.project = project
        self.kernel = path.split('/')[-2]
        self.protocol = self.selected_subprotocol
        server = await project_server(project, grant['origin'])
        url = f'ws://127.0.0.1:{server["port"]}{self.request.uri}'
        self.upstream = await websocket_connect(
            HTTPRequest(url, headers={'Authorization': f'token {server["token"]}'}),
            subprotocols=[self.protocol] if self.protocol else None,
            max_message_size=16 * 1024 * 1024,
        )
        asyncio.create_task(self.receive())

    async def receive(self):
        while self.upstream:
            message = await self.upstream.read_message()
            if message is None:
                self.close()
                break
            if self.kernel != 'events':
                from studio_jupyter.timings import record_reply

                record_reply(self.project, self.kernel, message, self.protocol)
            try:
                await self.write_message(message, binary=isinstance(message, bytes))
            except WebSocketClosedError:
                self.close()
                break

    async def on_message(self, message):
        if self.upstream:
            from studio_jupyter.timings import record_request

            if self.kernel != 'events':
                record_request(self.project, self.kernel, message, self.protocol)
            await self.upstream.write_message(
                message, binary=isinstance(message, bytes)
            )

    def on_close(self):
        if self.upstream:
            self.upstream.close()
            self.upstream = None


class Health(RequestHandler):
    def get(self):
        self.finish({'status': 'ok'})


class AccessReady(RequestHandler):
    def get(self):
        self.set_header('Content-Type', 'text/plain; charset=UTF-8')
        self.finish(
            'Accesso Notebook pronto. Torna a Studio e scegli "Riprova apertura".'
        )


def main():
    import threading

    from studio_jupyter.environments import work
    from studio_jupyter.shutdown import install_shutdown

    stop = threading.Event()
    worker = threading.Thread(target=work, args=(stop,), daemon=True)
    worker.start()
    from studio_jupyter.datascripts import work as datascript_work

    threading.Thread(target=datascript_work, args=(stop,), daemon=True).start()
    from studio_jupyter.etl_runner import work as etl_work

    for lane in ('preview', 'run'):
        threading.Thread(target=etl_work, args=(lane, stop), daemon=True).start()
    install_shutdown(IOLoop.current(), stop, worker)
    app = Application(
        [
            (r'/health', Health),
            (r'/access', AccessReady),
            (r'/launch', Launch),
            (
                r'/p/([a-f0-9]+)/(api/kernels/[^/]+/channels|api/events/subscribe)',
                Channels,
            ),
            (r'/p/([a-f0-9]+)/(.*)', Proxy),
        ],
        websocket_max_message_size=16 * 1024 * 1024,
    )
    app.listen(
        int(os.environ.get('STUDIO_GATEWAY_PORT', '3002')),
        xheaders=True,
        max_body_size=20 * 1024 * 1024,
    )
    PeriodicCallback(cleanup_servers, 10000).start()
    IOLoop.current().start()


if __name__ == '__main__':
    main()
