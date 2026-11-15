"""Containers may disappear between the daemon's list and inspect operations."""

import unittest
from unittest.mock import Mock, patch

from docker.errors import NotFound
from studio_jupyter import containers


class ContainerListingTests(unittest.TestCase):
    def test_disappearing_container_does_not_stop_reconciliation(self):
        client = Mock()
        remaining = Mock()
        client.containers.list.side_effect = NotFound('removed during inspection')
        client.api.containers.return_value = [{'Id': 'removed'}, {'Id': 'remaining'}]
        client.containers.get.side_effect = [NotFound('removed'), remaining]
        with patch.object(containers, 'client', return_value=client):
            self.assertEqual(containers.owned_containers(role='kernel'), [remaining])


if __name__ == '__main__':
    unittest.main()
