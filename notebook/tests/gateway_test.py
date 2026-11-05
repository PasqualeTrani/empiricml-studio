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


if __name__ == '__main__':
    unittest.main(verbosity=2)
