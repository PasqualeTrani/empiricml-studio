"""Native HTTP/WebSocket execution against disposable, real Docker kernels."""

import json
import re
import time
import unittest
from urllib.parse import urljoin
from uuid import uuid4

import requests
import websocket
from studio.db import session
from studio.notebook_access import sign
from studio.records import records


class RuntimeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import os

        instance = os.environ.get('STUDIO_NOTEBOOK_INSTANCE', '')
        if (
            not instance.startswith('studio-jupyter-test-')
            and instance != 'studio-jupyter-verification'
        ):
            raise RuntimeError('Runtime tests require their own manager and volumes')
        with session() as db:
            notebook = records(db, 'python-notebook')[0]
            cls.project = notebook.parent_id
            cls.path = notebook.id + '/' + notebook.data['title'] + '.ipynb'
            grant = sign(
                {
                    'project': cls.project,
                    'notebook': notebook.id,
                    'origin': 'http://localhost:3000',
                    'expires': time.time() + 60,
                    'nonce': uuid4().hex,
                }
            )
        base = f'http://127.0.0.1:{os.environ.get("STUDIO_GATEWAY_PORT", "3902")}'
        cls.client = requests.Session()
        response = cls.client.get(
            base + '/launch', params={'ticket': grant}, timeout=60
        )
        response.raise_for_status()
        cls.url = f'{base}/p/{cls.project}/'

    def setUp(self):
        response = self.client.post(
            self.url + 'api/sessions',
            json={
                'path': self.path.split('/')[0] + '/' + str(uuid4()),
                'name': 'Runtime verification',
                'type': 'notebook',
                'kernel': {'name': 'studio'},
            },
            timeout=120,
        )
        response.raise_for_status()
        self.session_id = response.json()['id']
        self.kernel = response.json()['kernel']['id']
        self.connect()

    def connect(self):
        cookie = '; '.join(
            f'{key}={value}' for key, value in self.client.cookies.items()
        )
        self.ws = websocket.create_connection(
            self.url.replace('http:', 'ws:')
            + f'api/kernels/{self.kernel}/channels?session_id={uuid4().hex}',
            cookie=cookie,
            timeout=30,
        )

    def tearDown(self):
        self.ws.close()
        response = self.client.delete(
            self.url + f'api/sessions/{self.session_id}', timeout=30
        )
        expected = {204, 404} if getattr(self, 'terminated', False) else {204}
        self.assertIn(response.status_code, expected, response.text)

    def send(self, code, cell=None, stop_on_error=False):
        identifier = uuid4().hex
        self.ws.send(
            json.dumps(
                {
                    'header': {
                        'msg_id': identifier,
                        'username': 'studio-test',
                        'session': uuid4().hex,
                        'date': '2026-11-05T00:00:00Z',
                        'msg_type': 'execute_request',
                        'version': '5.3',
                    },
                    'parent_header': {},
                    'metadata': {'cellId': cell or uuid4().hex},
                    'channel': 'shell',
                    'content': {
                        'code': code,
                        'silent': False,
                        'store_history': True,
                        'user_expressions': {},
                        'allow_stdin': False,
                        'stop_on_error': stop_on_error,
                    },
                }
            )
        )
        return identifier

    def receive(self, identifier):
        outputs = []
        while True:
            message = json.loads(self.ws.recv())
            if message['parent_header'].get('msg_id') != identifier:
                continue
            outputs.append(message)
            if message['msg_type'] == 'execute_reply':
                return message, outputs

    def timings(self):
        response = self.client.get(
            self.url + f'studio/timings/{self.kernel}', timeout=10
        )
        response.raise_for_status()
        return response.json()['timings']

    def test_native_assets_preserve_a_single_javascript_content_type(self):
        page = self.client.get(self.url + 'notebooks/' + self.path, timeout=10)
        page.raise_for_status()
        script = re.search(r'src="([^\"]*main\.[^\"]+\.js[^\"]*)"', page.text)
        self.assertIsNotNone(script)
        response = self.client.get(urljoin(self.url, script.group(1)), timeout=10)
        response.raise_for_status()
        types = response.raw.headers.getlist('Content-Type')
        self.assertEqual(types, ['application/javascript'])

    def test_real_python_and_container_boundaries(self):
        code = """
import sys, os, socket
assert sys.version_info[:2] == (3, 12)
assert not os.path.exists('/data')
assert not os.path.exists('/var/run/docker.sock')
assert len(os.listdir('/environments')) == 1
try:
    open(sys.prefix + '/forbidden', 'w')
except OSError:
    pass
else:
    raise AssertionError('Active environment is writable')
for address in [('1.1.1.1', 443), ('127.0.0.1', 3902)]:
    try:
        socket.create_connection(address, timeout=0.5)
    except OSError:
        pass
    else:
        raise AssertionError('Kernel has forbidden network access')
print(6 * 7)
"""
        reply, outputs = self.receive(self.send(code))
        self.assertEqual(reply['content']['status'], 'ok', outputs)
        self.assertTrue(
            any(
                '42' in message.get('content', {}).get('text', '')
                for message in outputs
            )
        )

    def test_dataset_snapshot_helpers_preserve_lazyframe_completions(self):
        code = """
import jedi
source = 'from studio_data import scan_dataset\\ndf = scan_dataset("dataset", "snapshot")\\ndf.'
matches = jedi.Script(source).complete()
assert {'collect', 'filter', 'select'} <= {match.name for match in matches}
"""
        reply, outputs = self.receive(self.send(code))
        self.assertEqual(reply['content']['status'], 'ok', outputs)

    def test_execution_timing_excludes_queue_wait_and_survives_reconnect(self):
        first = self.send('import time; time.sleep(1)', 'first')
        second = self.send('time.sleep(0.1)', 'second')
        deadline = time.monotonic() + 5
        queued = self.timings()
        while second not in queued and time.monotonic() < deadline:
            time.sleep(0.05)
            queued = self.timings()
        self.assertEqual(queued[second]['status'], 'queued')
        self.receive(first)
        self.receive(second)
        self.ws.close()
        self.connect()
        result = self.timings()
        self.assertGreaterEqual(result[first]['duration'], 1)
        self.assertLess(result[second]['duration'], 0.8)
        self.assertEqual(result[second]['status'], 'ok')

    def test_queued_cells_aborted_after_an_error_stop_waiting(self):
        first = self.send(
            'import time; time.sleep(0.3); raise ValueError("stop")', stop_on_error=True
        )
        second = self.send('should_not_run = True', 'aborted-cell')
        self.receive(first)
        reply, _ = self.receive(second)
        self.assertIn(reply['content']['status'], {'abort', 'aborted'})
        self.assertEqual(self.timings()[second]['status'], 'abort')

    def test_error_interrupt_and_restart(self):
        request = self.send('raise ValueError("expected failure")')
        reply, _ = self.receive(request)
        self.assertEqual(reply['content']['status'], 'error')
        self.assertEqual(self.timings()[request]['status'], 'error')
        request = self.send('import time; time.sleep(30)')
        time.sleep(0.4)
        self.client.post(
            self.url + f'api/kernels/{self.kernel}/interrupt', timeout=10
        ).raise_for_status()
        self.receive(request)
        self.assertEqual(self.timings()[request]['status'], 'interrupted')
        self.receive(self.send('value_before_restart = 42'))
        self.client.post(
            self.url + f'api/kernels/{self.kernel}/restart', timeout=60
        ).raise_for_status()
        self.ws.close()
        self.connect()
        reply, outputs = self.receive(
            self.send('assert "value_before_restart" not in globals()')
        )
        self.assertEqual(reply['content']['status'], 'ok', outputs)

    def test_package_magics_and_output_budget(self):
        reply, outputs = self.receive(self.send('%pip install requests'))
        self.assertEqual(reply['content']['status'], 'error')
        self.assertIn('project environment panel', str(outputs))
        reply, outputs = self.receive(self.send('print("x" * (9 * 1024 * 1024))'))
        self.assertEqual(reply['content']['status'], 'ok')
        self.assertIn('output budget reached', str(outputs))
        self.assertLess(len(json.dumps(outputs)), 1024 * 1024)

    def test_workspace_budget_and_memory_termination(self):
        reply, outputs = self.receive(
            self.send(
                'import errno\n'
                'try:\n'
                "    with open('/work/budget-test', 'wb') as stream:\n"
                "        for _ in range(300): stream.write(b'x' * (1024 * 1024))\n"
                'except OSError as error:\n'
                '    assert error.errno == errno.ENOSPC\n'
                'else:\n'
                "    raise AssertionError('Workspace exceeded its budget')\n"
                'finally:\n'
                "    import os; os.unlink('/work/budget-test')\n"
            )
        )
        self.assertEqual(reply['content']['status'], 'ok', outputs)
        request = self.send('allocation = bytearray(2 * 1024 ** 3)', 'memory-limit')
        self.terminated = True
        deadline = time.monotonic() + 30
        result = {}
        while time.monotonic() < deadline:
            result = self.timings().get(request, {})
            if result.get('status') == 'interrupted':
                break
            time.sleep(0.2)
        self.assertEqual(result.get('status'), 'interrupted')
        self.assertNotIn('duration', result)

    def test_notebooks_share_packages_but_not_variables(self):
        from studio.python_notebooks import create, delete

        with session() as db:
            other = create(db, self.project, 'Independent session')
        response = self.client.post(
            self.url + 'api/sessions',
            json={
                'path': other['id'] + '/Independent session.ipynb',
                'type': 'notebook',
                'kernel': {'name': 'studio'},
            },
            timeout=120,
        )
        response.raise_for_status()
        second = response.json()
        original_socket, original_kernel = self.ws, self.kernel
        try:
            self.receive(
                self.send('import sys; shared_prefix = sys.prefix; private_value = 42')
            )
            self.kernel = second['kernel']['id']
            self.connect()
            reply, outputs = self.receive(
                self.send(
                    'import empml, polars, sys; assert "private_value" not in globals(); '
                    f'assert sys.prefix.startswith("/environments/{self.project}/")'
                )
            )
            self.assertEqual(reply['content']['status'], 'ok', outputs)
            self.ws.close()
        finally:
            self.ws, self.kernel = original_socket, original_kernel
            self.client.delete(self.url + 'api/sessions/' + second['id'], timeout=30)
            with session() as db:
                delete(db, other['id'])

    def test_project_authentication_origin_and_disabled_capabilities(self):
        self.assertEqual(
            requests.get(self.url + 'api/contents', timeout=10).status_code, 403
        )
        self.assertEqual(
            self.client.get(
                self.url + 'api/contents',
                headers={'Origin': 'http://localhost:3000'},
                timeout=10,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(self.url + 'api/terminals', timeout=10).status_code, 403
        )
        self.assertEqual(
            self.client.get(
                self.url + 'files/../../etc/passwd', timeout=10
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.get(
                self.url.replace(self.project, '0' * 32) + 'api/contents', timeout=10
            ).status_code,
            403,
        )

    def test_native_contents_revision_and_cell_type_validation(self):
        response = self.client.get(
            self.url + 'api/contents/' + self.path,
            params={'content': 1, 'hash': 1},
            timeout=10,
        )
        response.raise_for_status()
        model = response.json()
        saved = self.client.put(
            self.url + 'api/contents/' + self.path, json=model, timeout=10
        )
        self.assertEqual(saved.status_code, 200, saved.text)
        stale = self.client.put(
            self.url + 'api/contents/' + self.path, json=model, timeout=10
        )
        self.assertEqual(stale.status_code, 409, stale.text)
        model['content']['cells'] = [
            {'cell_type': 'raw', 'metadata': {}, 'source': 'unsupported'}
        ]
        rejected = self.client.put(
            self.url + 'api/contents/' + self.path, json=model, timeout=10
        )
        self.assertEqual(rejected.status_code, 400, rejected.text)


if __name__ == '__main__':
    unittest.main(verbosity=2)
