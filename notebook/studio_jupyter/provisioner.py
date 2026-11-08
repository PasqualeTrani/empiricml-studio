"""Jupyter kernel provisioner with IPC-only, read-only project mounts."""

import asyncio
import os
import signal
from pathlib import Path

from docker.errors import NotFound
from jupyter_client.provisioning import KernelProvisionerBase
from studio.db import Record, session
from studio.project_environments import environment
from studio.retention import lease

from studio_jupyter import containers
from studio_jupyter.datasets import manifest


class ContainerProvisioner(KernelProvisionerBase):
    container = None

    @property
    def has_process(self):
        return self.container is not None

    async def pre_launch(self, **kwargs):
        self.notebook_id = kwargs.get('env', {}).get('STUDIO_NOTEBOOK_ID')
        kwargs = await super().pre_launch(**kwargs)
        project = os.environ['STUDIO_PROJECT_ID']
        self.runtime = Path('/runtime') / project / self.kernel_id
        containers.writable_directory(self.runtime)
        for filename in ('queued.json', 'timings.json'):
            (self.runtime / filename).unlink(missing_ok=True)
        self.parent.transport = 'ipc'
        self.parent.ip = str(self.runtime / 'channel')
        self.parent.connection_file = str(self.runtime / 'connection.json')
        Path(self.parent.connection_file).unlink(missing_ok=True)
        self.parent.write_connection_file()
        os.chmod(self.parent.connection_file, 0o644)
        self.connection_info = self.parent.get_connection_info()
        kwargs['cmd'] = self.parent.format_kernel_cmd()
        return kwargs

    async def launch_kernel(self, cmd, **kwargs):
        return await asyncio.to_thread(self._launch)

    def _launch(self):
        import fcntl

        with open('/runtime/kernel-launch.lock', 'w') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            active = [
                c
                for c in containers.owned_containers(role='kernel')
                if c.status in {'running', 'created'}
            ]
            if len(active) >= int(os.environ.get('STUDIO_MAX_KERNELS', '2')):
                raise RuntimeError(
                    'The active kernel budget is full. Shut down another notebook kernel.'
                )
            project = os.environ['STUDIO_PROJECT_ID']
            with session() as db:
                state = environment(db, project).data
                version = state['activeVersion']
                if not version or state['operation']['status'] == 'approved':
                    raise RuntimeError('The project environment is not ready')
            prefix = f'/environments/{project}/{version}'
            volumes = containers.mounts()
            mounts = [
                containers.volume_mount(
                    volumes['/environments'], prefix, f'{project}/{version}'
                ),
                containers.volume_mount(
                    volumes['/runtime'],
                    str(self.runtime),
                    f'{project}/{self.kernel_id}',
                    False,
                ),
            ]
            self.snapshot_lease = 'kernel:' + self.kernel_id
            datasets, root = manifest(project, self.snapshot_lease)
            from studio_jupyter.runtime_files import write_json

            write_json(self.runtime / 'datasets.json', datasets)
            os.chmod(self.runtime / 'datasets.json', 0o644)
            if root:
                mounts.append(
                    containers.volume_mount(
                        volumes['/data'], '/datasets', str(root.relative_to('/data'))
                    )
                )
            env = {
                'HOME': '/work',
                'PYTHONPATH': '/opt/studio',
                'PYTHONDONTWRITEBYTECODE': '1',
                'STUDIO_RUNTIME': str(self.runtime),
                'POLARS_MAX_THREADS': '1',
                'OMP_NUM_THREADS': '1',
                'OPENBLAS_NUM_THREADS': '1',
                'MPLCONFIGDIR': '/work/.matplotlib',
                'STUDIO_OUTPUT_BYTES': os.environ.get('STUDIO_OUTPUT_BYTES', '8388608'),
            }
            self.container = containers.run(
                'kernel',
                project,
                [
                    f'{prefix}/bin/python',
                    '-m',
                    'studio_kernel',
                    '-f',
                    self.parent.connection_file,
                ],
                {
                    'mounts': mounts,
                    'environment': env,
                    'notebook': self.notebook_id,
                    'kernel': self.kernel_id,
                },
            )
            return self.connection_info

    async def poll(self):
        if not self.container:
            return 0
        try:
            await asyncio.to_thread(self.container.reload)
            with session() as db:
                protection = db.get(Record, self.snapshot_lease)
                if protection:
                    lease(db, protection.data['versions'], protection.id)
            return (
                None
                if self.container.status == 'running'
                else self.container.attrs['State']['ExitCode']
            )
        except Exception:
            return 1

    async def wait(self):
        while await self.poll() is None:
            await asyncio.sleep(0.1)
        return await self.poll()

    async def send_signal(self, signum):
        if self.container and await self.poll() is None:
            await asyncio.to_thread(self.container.kill, signal=signum)

    async def kill(self, restart=False):
        await self.send_signal(signal.SIGKILL)

    async def terminate(self, restart=False):
        await self.send_signal(signal.SIGTERM)

    async def cleanup(self, restart=False):
        if self.container:
            try:
                await asyncio.to_thread(self.container.remove, force=True)
            except NotFound:
                pass
            finally:
                self.container = None
                with session() as db:
                    protection = db.get(Record, getattr(self, 'snapshot_lease', ''))
                    if protection:
                        db.delete(protection)
