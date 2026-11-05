"""Bind every kernel to an existing project notebook before allocating resources."""

import asyncio

from jupyter_client.kernelspec import KernelSpecManager
from jupyter_server.services.kernels.kernelmanager import AsyncMappingKernelManager
from studio.db import session
from studio.records import require

from studio_jupyter.contents import owned, project_id


class StudioKernelManager(AsyncMappingKernelManager):
    def _handle_kernel_died(self, kernel_id):
        kernel = self.get_kernel(kernel_id)
        asyncio.create_task(kernel.provisioner.cleanup())
        super()._handle_kernel_died(kernel_id)

    async def start_kernel(self, *, kernel_id=None, path=None, **kwargs):
        with session() as db:
            record = owned(db, path or '')
            kwargs['env'] = {**kwargs.get('env', {}), 'STUDIO_NOTEBOOK_ID': record.id}
        return await super().start_kernel(kernel_id=kernel_id, path=path, **kwargs)


class StudioKernelSpecManager(KernelSpecManager):
    def get_kernel_spec(self, kernel_name):
        specification = super().get_kernel_spec(kernel_name)
        with session() as db:
            name = require(db, project_id(), 'project').data['name']
        specification.display_name = f'Python · {name}'
        return specification
