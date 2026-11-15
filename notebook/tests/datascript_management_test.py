"""Environment leases, manager recovery and public-address validation."""

import json
import socket
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from studio_datascript.proxy import public_destination
from studio_jupyter import datascripts, environment_cleanup


class DatascriptManagementTests(unittest.TestCase):
    def test_environment_versions_retain_only_active_run_leases(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            project = root / 'project'
            project.mkdir()
            for version in ('current', 'queued', 'running', 'retired'):
                (project / version).mkdir()
            runs = [
                Mock(
                    data={
                        'projectId': 'project',
                        'environmentVersion': version,
                        'status': status,
                    }
                )
                for version, status in [
                    ('queued', 'queued'),
                    ('running', 'running'),
                    ('retired', 'completed'),
                ]
            ]
            with (
                patch.object(environment_cleanup, 'Path', return_value=root),
                patch.object(environment_cleanup, 'records', return_value=runs),
            ):
                environment_cleanup.cleanup_versions(
                    {
                        'projectId': 'project',
                        'activeVersion': 'current',
                        'operation': {'status': 'completed'},
                    }
                )
            self.assertEqual(
                {path.name for path in project.iterdir()},
                {'current', 'queued', 'running'},
            )

    def test_manager_recovery_interrupts_without_retrying(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for name in ('active', 'queued'):
                (root / name).mkdir()
            (root / 'active' / 'running.json').write_text('{}')
            (root / 'queued' / 'ready.json').write_text('{}')
            client = Mock()
            client.networks.list.return_value = []
            with (
                patch.object(datascripts.containers, 'client', return_value=client),
                patch.object(
                    datascripts.containers, 'owned_containers', return_value=[]
                ),
            ):
                datascripts.recover(root)
            result = json.loads((root / 'active' / 'response.json').read_text())
            self.assertTrue(result['interrupted'])
            self.assertFalse((root / 'queued' / 'response.json').exists())

    def test_proxy_rejects_private_metadata_and_mixed_dns_answers(self):
        for addresses in [
            ('127.0.0.1',),
            ('169.254.169.254',),
            ('::1',),
            ('93.184.216.34', '10.0.0.1'),
        ]:
            resolved = [
                (socket.AF_INET, socket.SOCK_STREAM, 0, '', (address, 80))
                for address in addresses
            ]
            with (
                patch('socket.getaddrinfo', return_value=resolved),
                patch('socket.socket') as connection,
            ):
                with self.assertRaises(ValueError):
                    public_destination('example.test', 80)
                connection.assert_not_called()

    def test_proxy_pins_validated_address(self):
        resolved = [(socket.AF_INET, socket.SOCK_STREAM, 0, '', ('93.184.216.34', 80))]
        with (
            patch('socket.getaddrinfo', return_value=resolved) as lookup,
            patch('socket.socket') as connection,
        ):
            public_destination('example.test', 80)
            lookup.assert_called_once()
            connection.return_value.connect.assert_called_once_with(
                ('93.184.216.34', 80)
            )

    def test_proxy_rejects_infrastructure_hostname_variants_before_dns(self):
        for host in (
            'studio.app.github.dev.',
            'STUDIO.APP.GITHUB.DEV',
            '168.63.129.16.',
        ):
            with patch('socket.getaddrinfo') as lookup:
                with self.assertRaises(ValueError):
                    public_destination(host, 443)
                lookup.assert_not_called()


if __name__ == '__main__':
    unittest.main()
