import type { JupyterFrontEndPlugin } from '@jupyterlab/application';
import {
  ISessionContextDialogs,
  SessionContextDialogs,
} from '@jupyterlab/apputils';
import { studioContext } from './context';

class ProjectEnvironmentDialogs extends SessionContextDialogs {
  async selectKernel() {
    const config = await studioContext();
    window.parent.postMessage(
      { type: 'studio:environment' },
      config.parentOrigin,
    );
  }
}

export const environmentPlugin: JupyterFrontEndPlugin<ISessionContextDialogs> =
  {
    id: 'empiricml-studio:environment',
    autoStart: true,
    provides: ISessionContextDialogs,
    activate: () => new ProjectEnvironmentDialogs(),
  };
