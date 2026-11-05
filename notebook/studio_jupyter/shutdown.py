"""Stop this instance's external containers before its manager exits."""

import asyncio
import signal

from docker.errors import NotFound

from studio_jupyter import containers
from studio_jupyter.project_servers import SERVERS


def remove_owned_containers():
    for container in containers.owned_containers():
        try:
            container.remove(force=True)
        except NotFound:
            pass


def install_shutdown(loop, stop, worker):
    async def shutdown():
        if stop.is_set():
            return
        stop.set()
        try:
            for server in SERVERS.values():
                if server['process'].poll() is None:
                    server['process'].terminate()
            await asyncio.to_thread(remove_owned_containers)
            await asyncio.to_thread(worker.join, 5)
            await asyncio.to_thread(remove_owned_containers)
        finally:
            loop.stop()

    for signum in (signal.SIGTERM, signal.SIGINT):
        signal.signal(signum, lambda *_: loop.add_callback_from_signal(shutdown))
