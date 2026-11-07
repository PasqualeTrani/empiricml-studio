"""Worker deadlines and cancellation reclaim the process, not just the request."""

import asyncio

import pytest
from studio.dashboard.worker import Supervisor


class SilentConnection:
    def send(self, _):
        pass

    def poll(self):
        return False


class LiveProcess:
    def is_alive(self):
        return True


@pytest.mark.parametrize('cancel', [False, True])
def test_supervisor_interrupts_timed_out_or_disconnected_work(cancel):
    supervisor = Supervisor(timeout=0.03)
    supervisor.connection = SilentConnection()
    supervisor.process = LiveProcess()
    stopped = []
    supervisor.start = lambda: None
    supervisor.stop = lambda: stopped.append(True)

    async def disconnected():
        return cancel

    with pytest.raises(asyncio.CancelledError if cancel else TimeoutError):
        asyncio.run(supervisor.run({}, disconnected))
    assert stopped == ([] if cancel else [True])


def test_real_spawn_process_is_reused_and_recovers_after_termination():
    async def exercise():
        supervisor = Supervisor()
        payload = {
            'definition': {'pages': [{'id': 'p', 'items': []}]},
            'pageId': 'p',
            'validateOnly': False,
        }
        try:
            assert await supervisor.run(payload) == {}
            first = supervisor.process.pid
            assert await supervisor.run(payload) == {}
            assert supervisor.process.pid == first
            supervisor.process.terminate()
            supervisor.process.join()
            assert await supervisor.run(payload) == {}
            assert supervisor.process.pid != first
        finally:
            supervisor.stop()

    asyncio.run(exercise())
