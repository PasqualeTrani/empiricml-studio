"""Configuration shared by the per-project Notebook 7 servers."""

import os
from pathlib import Path

from studio_jupyter.contents import StudioContentsManager
from studio_jupyter.kernel_manager import StudioKernelManager, StudioKernelSpecManager

c = get_config()  # noqa: F821
c.ServerApp.ip = '127.0.0.1'
c.ServerApp.port = int(os.environ['STUDIO_JUPYTER_PORT'])
c.ServerApp.port_retries = 0
c.ServerApp.base_url = f'/p/{os.environ["STUDIO_PROJECT_ID"]}/'
c.ServerApp.open_browser = False
c.ServerApp.allow_root = True
c.ServerApp.allow_remote_access = True
c.ServerApp.contents_manager_class = StudioContentsManager
c.ServerApp.kernel_manager_class = StudioKernelManager
c.ServerApp.kernel_spec_manager_class = StudioKernelSpecManager
c.ServerApp.terminals_enabled = False
c.ServerApp.jpserver_extensions = {
    'notebook': True,
    'jupyterlab': False,
    'jupyter_lsp': False,
    'jupyter_server_terminals': False,
}
c.ServerApp.tornado_settings = {
    'headers': {
        'Content-Security-Policy': f'frame-ancestors {os.environ["STUDIO_PARENT_ORIGIN"]}'
    }
}
c.IdentityProvider.token = os.environ['STUDIO_JUPYTER_TOKEN']
c.ServerApp.disable_check_xsrf = False
c.MappingKernelManager.cull_idle_timeout = int(
    os.environ.get('STUDIO_KERNEL_IDLE_SECONDS', '1800')
)
c.MappingKernelManager.cull_connected = False
c.MappingKernelManager.cull_busy = False
c.MappingKernelManager.cull_interval = 60
c.KernelSpecManager.allowed_kernelspecs = {'studio'}
c.MultiKernelManager.default_kernel_name = 'studio'
# Keep native death detection, but never automatically restart or rerun a kernel.
c.KernelManager.autorestart = True
c.KernelRestarter.restart_limit = 0
c.ZMQChannelsWebsocketConnection.iopub_data_rate_limit = 1_000_000
c.ZMQChannelsWebsocketConnection.iopub_msg_rate_limit = 1000
c.LabApp.extension_manager = 'readonly'
# Native completion's one-second default discards cold Jedi replies at 0.5 CPU.
c.JupyterNotebookApp.app_settings_dir = '/opt/studio/settings'
c.NotebookApp.tornado_settings = c.ServerApp.tornado_settings
c.LabApp.tornado_settings = c.ServerApp.tornado_settings

c.NotebookNotary.data_dir = (
    f'/data/python-notebooks/{os.environ["STUDIO_PROJECT_ID"]}/notary'
)
c.NotebookNotary.db_file = c.NotebookNotary.data_dir + '/signatures.db'

Path(c.NotebookNotary.data_dir).mkdir(parents=True, exist_ok=True, mode=0o700)
