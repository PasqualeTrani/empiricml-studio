"""Real candidate installations preserve the active environment until confirmation."""

import time
import unittest

from studio.db import session
from studio.project_environments import decide, environment, request_operation
from studio.records import records


class EnvironmentTests(unittest.TestCase):
    def state(self):
        with session() as db:
            return environment(db, self.project).data

    def wait(self, status):
        deadline = time.monotonic() + 1200
        while time.monotonic() < deadline:
            state = self.state()
            if state['operation']['status'] == status:
                return state
            if state['operation']['status'] == 'failed':
                self.fail(state['operation']['error'])
            time.sleep(1)
        self.fail(f'Environment did not reach {status}')

    def request(self, kind, package=None):
        with session() as db:
            request_operation(db, self.project, kind, package)

    def decide(self, accept):
        with session() as db:
            decide(db, self.project, self.state()['operation']['id'], accept)

    def test_candidates_cancel_activate_fail_and_reset(self):
        import os

        if not os.environ['STUDIO_NOTEBOOK_INSTANCE'].startswith(
            'studio-jupyter-test-'
        ):
            self.fail('Environment tests require disposable volumes')
        with session() as db:
            self.project = records(db, 'project')[0].id
        original = self.state()['activeVersion']
        self.request('install', {'name': 'humanize', 'version': '4.12.3'})
        ready = self.wait('awaiting-confirmation')
        self.assertEqual(ready['activeVersion'], original)
        self.assertIn(
            'humanize', [p['name'].lower() for p in ready['operation']['packages']]
        )
        self.decide(False)
        self.assertEqual(self.state()['activeVersion'], original)
        self.request('install', {'name': 'humanize', 'version': '4.12.3'})
        self.wait('awaiting-confirmation')
        self.decide(True)
        installed = self.wait('completed')
        self.assertNotEqual(installed['activeVersion'], original)
        self.assertIn('humanize', [p['name'].lower() for p in installed['packages']])
        self.request('install', {'name': 'studio-package-that-does-not-exist-92735'})
        deadline = time.monotonic() + 120
        while (
            self.state()['operation']['status'] != 'failed'
            and time.monotonic() < deadline
        ):
            time.sleep(1)
        self.assertEqual(self.state()['operation']['status'], 'failed')
        self.assertEqual(self.state()['activeVersion'], installed['activeVersion'])
        self.request('reset')
        self.wait('awaiting-confirmation')
        self.decide(True)
        reset = self.wait('completed')
        self.assertNotIn('humanize', [p['name'].lower() for p in reset['packages']])
        with session() as db:
            self.assertTrue(records(db, 'python-notebook', self.project))


if __name__ == '__main__':
    unittest.main(verbosity=2)
