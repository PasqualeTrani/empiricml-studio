"""Real isolated Datascript containers, output contracts and private egress."""

import json
import shutil
import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

from studio.db import DATA_DIR, session
from studio.records import records
from studio_jupyter import containers, datascripts


class DatascriptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not containers.instance().startswith('studio-jupyter-test-'):
            raise RuntimeError('Datascript tests require isolated test volumes')
        with session() as db:
            state = next(
                r.data
                for r in records(db, 'project-environment')
                if r.data['activeVersion']
            )
        cls.project, cls.version = state['projectId'], state['activeVersion']

    def run_code(self, code, timeout=30):
        directory = DATA_DIR / 'datascript-isolation' / uuid4().hex
        for child in ('inputs', 'output', 'channel'):
            (directory / child).mkdir(parents=True)
            (directory / child).chmod(0o777)
        (directory / 'inputs' / 'script.py').write_text(code)
        (directory / 'lease').touch()
        (directory / 'running.json').write_text(
            json.dumps(
                {
                    'jobId': directory.name,
                    'projectId': self.project,
                    'environmentVersion': self.version,
                    'expires': time.time() + timeout,
                }
            )
        )
        # The manager lane must not recover this test-owned request mid-execution.
        try:
            stop = threading.Event()
            thread = threading.Thread(target=self.lease, args=(directory, stop))
            thread.start()
            try:
                datascripts.run_request(directory, stop)
            finally:
                stop.set()
                thread.join()
            return json.loads((directory / 'response.json').read_text())
        finally:
            shutil.rmtree(directory, ignore_errors=True)

    @staticmethod
    def lease(directory, stop):
        while not stop.wait(1):
            (directory / 'lease').touch()

    def test_module_contract_logs_and_empty_schema(self):
        result = self.run_code(
            'import polars as pl\nVALUE=4\ndef helper():\n    print("hello")\n    return pl.DataFrame(schema={"x": pl.Int64})\ndef main():\n    return helper()'
        )
        self.assertNotIn('error', result, result)
        self.assertEqual(result['logs'], 'hello\n')
        for value in (
            'None',
            'pl.LazyFrame({"x": [1]})',
            '__import__("pandas").DataFrame({"x": [1]})',
        ):
            result = self.run_code(
                f'import polars as pl\ndef main():\n    return {value}'
            )
            self.assertIn('polars.DataFrame', result['error'])

    def test_runtime_function_errors_and_timeout(self):
        for code, message in [
            ('x = 1', 'main'),
            ('def main(x):\n    pass', 'arguments'),
            ('async def main():\n    pass', 'synchronous'),
            ('def main():\n    raise RuntimeError("expected error")', 'expected error'),
        ]:
            self.assertIn(message, self.run_code(code)['error'])
        result = self.run_code(
            'import time\ndef main():\n    time.sleep(20)', timeout=2
        )
        self.assertIn('timeout', result['error'])

    def test_mounts_identity_limits_and_network_isolation(self):
        code = """import os, socket, urllib.request
from pathlib import Path
import polars as pl
def main():
    assert os.getuid() == 1000
    for path in ['/data/studio.sqlite', '/var/run/docker.sock', '/runtime', '/datasets']:
        assert not Path(path).exists(), path
    assert not any('SECRET' in key or 'TOKEN' in key for key in os.environ)
    try:
        Path('/opt/studio/probe').write_text('forbidden')
        raise AssertionError('Writable root filesystem')
    except OSError:
        pass
    for host in ['169.254.169.254', '127.0.0.1', '172.17.0.1']:
        try:
            socket.create_connection((host, 8000), timeout=0.2)
            raise AssertionError('Direct internal network access')
        except OSError:
            pass
        try:
            urllib.request.urlopen('http://' + host, timeout=2)
            raise AssertionError('Proxy internal network access')
        except OSError:
            pass
    return pl.DataFrame({'isolated': [True]})
"""
        result = self.run_code(code)
        self.assertNotIn('error', result, result)
        self.assertFalse(containers.owned_containers(role='datascript'))
        self.assertFalse(containers.owned_containers(role='datascript-proxy'))

    def test_controlled_external_http_service(self):
        original = datascripts.launch_proxy
        command = """import socket, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from studio_datascript import proxy
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"value": [42]}')
server = HTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
original = proxy.public_destination
def destination(host, port):
    if host == 'api.fixture.test':
        return socket.create_connection(server.server_address)
    return original(host, port)
proxy.public_destination = destination
proxy.main()
"""
        real_run = containers.run

        def launch(directory, request):
            def run(role, project, args, options):
                return real_run(
                    role, project, ['/opt/base/bin/python', '-c', command], options
                )

            with patch.object(containers, 'run', side_effect=run):
                return original(directory, request)

        with patch.object(datascripts, 'launch_proxy', side_effect=launch):
            result = self.run_code(
                'import json, urllib.request\nimport polars as pl\ndef main():\n    with urllib.request.urlopen("http://api.fixture.test", timeout=5) as response:\n        return pl.DataFrame(json.load(response))'
            )
        self.assertNotIn('error', result, result)


if __name__ == '__main__':
    unittest.main()
