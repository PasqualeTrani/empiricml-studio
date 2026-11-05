"""Execution timestamps measured in the kernel, including disconnected editors."""

import json
import os
import time
from pathlib import Path

from ipykernel.ipkernel import IPythonKernel
from ipykernel.kernelapp import IPKernelApp

from studio_kernel.output_budget import OutputBudget


class StudioKernel(IPythonKernel):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.output_budget = OutputBudget(self.session)
        self.timings = {}
        for name in ('pip', 'conda', 'mamba', 'micromamba'):
            self.shell.register_magic_function(self.package_help, 'line', name)

    @staticmethod
    def package_help(line):
        raise RuntimeError(
            'Manage packages from the project environment panel: click the kernel name in the top right corner.'
        )

    def persist_timing(self):
        root = Path(os.environ['STUDIO_RUNTIME'])
        temporary = root / 'timings.tmp'
        temporary.write_text(json.dumps(self.timings))
        temporary.replace(root / 'timings.json')

    def init_metadata(self, parent):
        metadata = super().init_metadata(parent)
        request = parent['header']['msg_id']
        cell = parent.get('metadata', {}).get('cellId')
        self.started = time.monotonic()
        self.current_request = request
        if len(self.timings) >= 2000:
            self.timings.pop(next(iter(self.timings)))
        self.timings[request] = {
            'request': request,
            'cell': cell,
            'started': time.time(),
            'status': 'running',
        }
        self.persist_timing()
        metadata['studio_execution'] = self.timings[request]
        return metadata

    def finish_metadata(self, parent, metadata, reply_content):
        timing = self.timings[parent['header']['msg_id']]
        timing.update(
            ended=time.time(),
            duration=time.monotonic() - self.started,
            status='interrupted'
            if reply_content.get('ename') == 'KeyboardInterrupt'
            else reply_content['status'],
        )
        if reply_content['status'] in {'abort', 'aborted'}:
            timing['status'] = 'abort'
            for field in ('started', 'ended', 'duration'):
                timing.pop(field, None)
        self.persist_timing()
        metadata['studio_execution'] = timing
        return super().finish_metadata(parent, metadata, reply_content)


IPKernelApp.launch_instance(kernel_class=StudioKernel)
