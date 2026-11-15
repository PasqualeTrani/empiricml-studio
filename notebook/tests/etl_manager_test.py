"""Manager recovery and cancellation remove isolated containers without retrying code."""

import json
import os
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from studio_jupyter import environment_cleanup, etl_runner


class EtlManagerTests(unittest.TestCase):
    def test_recovery_removes_only_its_lane_and_interrupts_claimed_requests(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            active = root / 'active'
            active.mkdir()
            (active / 'running.json').write_text('{}')
            queued = root / 'queued'
            queued.mkdir()
            (queued / 'ready.json').write_text('{}')
            container = Mock()
            with patch.object(
                etl_runner.containers, 'owned_containers', return_value=[container]
            ) as owned:
                etl_runner.recover(root, 'preview')
            owned.assert_called_once_with(role='etl-preview')
            container.remove.assert_called_once_with(force=True)
            self.assertIn(
                'restarted', json.loads((active / 'response.json').read_text())['error']
            )
            self.assertTrue((queued / 'ready.json').exists())
            self.assertFalse((queued / 'response.json').exists())

    def test_notebook_cleanup_preserves_custom_etl_containers(self):
        container = Mock()
        container.labels = {'com.empiricml.notebooks.role': 'etl-run'}
        with (
            patch.object(
                environment_cleanup.containers,
                'owned_containers',
                return_value=[container],
            ),
            patch.object(environment_cleanup, 'session'),
            patch.object(environment_cleanup, 'records', return_value=[]),
            patch.object(environment_cleanup, 'Path') as path,
        ):
            path.return_value.iterdir.return_value = []
            environment_cleanup.cleanup_deleted_resources()
        container.remove.assert_not_called()

    def test_cleanup_tolerates_a_response_consumed_by_the_caller(self):
        response = Mock()
        response.stat.side_effect = FileNotFoundError()
        root = Mock()
        root.glob.return_value = [response]
        etl_runner.cleanup_abandoned(root)

    def test_a_stopped_caller_expires_its_container_lease(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            lease = directory / 'lease'
            lease.touch()
            self.assertFalse(etl_runner.caller_stopped(directory, threading.Event()))
            os.utime(lease, (time.time() - 20, time.time() - 20))
            container = Mock(status='running')
            with self.assertRaisesRegex(ValueError, 'interrupted'):
                etl_runner.wait_for_exit(
                    container, directory, time.time() + 300, threading.Event()
                )

    def test_timeout_and_cancellation_force_remove_container(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / 'running.json').write_text(
                json.dumps({'expires': time.time() + 60, 'jobId': 'timeout-job'})
            )
            (directory / 'lease').touch()
            container = Mock(
                status='running', attrs={'State': {'StartedAt': '2026-01-01T00:00:00Z'}}
            )
            with (
                patch.object(etl_runner, 'launch', return_value=container),
                patch.object(
                    etl_runner, 'wait_for_exit', side_effect=TimeoutError('timeout')
                ),
            ):
                etl_runner.run_request(directory, 'run', threading.Event())
            container.remove.assert_called_once_with(force=True)
            self.assertEqual(
                json.loads((directory / 'response.json').read_text()),
                {'error': 'timeout'},
            )


if __name__ == '__main__':
    unittest.main()
