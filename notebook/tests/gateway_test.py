"""WebSocket disconnect races must not lose execution tracking."""

import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from studio_jupyter.gateway import Channels


class GatewayTests(unittest.IsolatedAsyncioTestCase):
    async def test_reply_arriving_after_browser_disconnect_uses_saved_protocol(self):
        class ClosedChannel:
            project = 'project'
            kernel = 'kernel'
            protocol = 'v1.kernel.websocket.jupyter.org'
            write_message = AsyncMock()
            close = Mock()

            @property
            def selected_subprotocol(self):
                raise AssertionError('The browser connection is already closed')

        channel = ClosedChannel()

        async def disconnect():
            channel.upstream = None
            return b'last-reply'

        channel.upstream = SimpleNamespace(read_message=disconnect)
        with patch('studio_jupyter.timings.record_reply') as record:
            await Channels.receive(channel)
        record.assert_called_once_with(
            'project', 'kernel', b'last-reply', channel.protocol
        )


class DatasetManifestTests(unittest.TestCase):
    def test_current_version_is_explicit_and_independent_of_version_order(self):
        from studio_jupyter.datasets import manifest

        dataset = SimpleNamespace(
            id='dataset', data={'name': 'Numbers', 'currentVersionId': 'current'}
        )
        versions = [{'id': 'historical'}, {'id': 'current'}]
        with (
            patch('studio_jupyter.datasets.session'),
            patch(
                'studio_jupyter.datasets.require', return_value=SimpleNamespace(data={})
            ),
            patch(
                'studio_jupyter.datasets.records',
                side_effect=lambda db, kind, *args: (
                    [dataset] if kind == 'project-dataset' else []
                ),
            ),
            patch('studio_jupyter.datasets.dataset_versions', return_value=versions),
        ):
            result, root = manifest('project')
        self.assertIsNone(root)
        self.assertEqual(
            result,
            [
                {
                    'id': 'dataset',
                    'name': 'Numbers',
                    'currentVersionId': 'current',
                    'versions': versions,
                    'selections': {'latest': 'current'},
                    'selectionError': None,
                }
            ],
        )


if __name__ == '__main__':
    unittest.main(verbosity=2)
