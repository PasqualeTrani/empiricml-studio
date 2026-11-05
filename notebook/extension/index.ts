import type {
  JupyterFrontEnd,
  JupyterFrontEndPlugin,
} from '@jupyterlab/application';
import { ToolbarButton } from '@jupyterlab/apputils';
import { INotebookTracker, type NotebookPanel } from '@jupyterlab/notebook';
import { installTimers } from './timers';
import { datasetPanel } from './datasets';
import { saveCopy } from './copies';

import { studioContext } from './context';
import { environmentPlugin } from './environment';

function revisionTransport(app: JupyterFrontEnd) {
  const contents = app.serviceManager.contents;
  const revisions = new Map<string, number>();
  const get = contents.get.bind(contents);
  const save = contents.save.bind(contents);
  const rename = contents.rename.bind(contents);
  contents.get = async (path, options) => {
    const result = await get(path, options);
    if (result.type === 'notebook' && result.content?.metadata?.studio_revision)
      revisions.set(path, result.content.metadata.studio_revision);
    return result;
  };
  contents.save = async (path, options) => {
    if (options?.type === 'notebook' && options.content) {
      options.content.metadata.studio_revision =
        revisions.get(path) ?? options.content.metadata.studio_revision;
    }
    const result = await save(path, options);
    const revision = (result as typeof result & { studioRevision?: number })
      .studioRevision;
    if (revision) revisions.set(path, revision);
    return result;
  };
  contents.rename = async (oldPath, newPath) => {
    const result = await rename(oldPath, newPath);
    const revision = revisions.get(oldPath);
    if (revision) revisions.set(newPath, revision + 1);
    return result;
  };
}

function restrictCells(panel: NotebookPanel) {
  const restrict = () => {
    panel.toolbar.node
      .querySelectorAll('option[value="raw"]')
      .forEach((option) => option.remove());
    const model = panel.content.model;
    if (!model) return;
    for (let index = 0; index < model.cells.length; index++) {
      if (model.cells.get(index).type === 'raw') {
        const cell = model.cells.get(index).toJSON();
        model.sharedModel.transact(() => {
          model.sharedModel.deleteCell(index);
          model.sharedModel.insertCell(index, {
            ...cell,
            cell_type: 'code',
            outputs: [],
            execution_count: null,
          });
        });
      }
    }
  };
  panel.content.model?.cells.changed.connect(restrict);
  const observer = new MutationObserver(restrict);
  observer.observe(panel.toolbar.node, { childList: true, subtree: true });
  restrict();
  panel.disposed.connect(() => observer.disconnect());
  panel.node.addEventListener(
    'keydown',
    (event) => {
      if (
        panel.content.mode === 'command' &&
        event.key.toLowerCase() === 'r' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
}

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'empiricml-studio:notebook',
  autoStart: true,
  requires: [INotebookTracker],
  activate: async (app: JupyterFrontEnd, tracker: INotebookTracker) => {
    revisionTransport(app);
    const config = await studioContext();
    const send = (data: object) =>
      window.parent.postMessage(data, config.parentOrigin);
    const style = document.createElement('style');
    style.textContent =
      '[data-command="notebook:change-cell-to-raw"] { display:none !important; } .studio-cell-timer { font: 12px monospace; color: var(--jp-ui-font-color2); padding: 2px 12px; text-align:right; } .studio-datasets { padding: 16px; overflow:auto; min-width:240px; } .studio-datasets button { display:block; margin:8px 0 20px; }';
    document.head.append(style);
    const setup = async (panel: NotebookPanel) => {
      await panel.context.ready;
      restrictCells(panel);
      panel.toolbar.insertItem(
        0,
        'studio-datasets',
        new ToolbarButton({
          label: 'Dataset',
          onClick: async () => {
            const widget = await datasetPanel(config.base, panel);
            app.shell.add(widget, 'left', { rank: 100 });
            app.shell.activateById(widget.id);
          },
        }),
      );
      panel.toolbar.insertItem(
        1,
        'studio-copy',
        new ToolbarButton({
          label: 'Salva una copia',
          onClick: () => {
            void saveCopy(panel, config.base);
          },
        }),
      );
      panel.context.saveAs = () => saveCopy(panel, config.base);
      const publishResource = () =>
        send({ type: 'studio:resource', id: panel.context.path.split('/')[0] });
      panel.context.pathChanged.connect(publishResource);
      publishResource();
      const flushTimers = installTimers(panel, config.base);
      const save = panel.context.save.bind(panel.context);
      panel.context.save = async () => {
        await flushTimers();
        return save();
      };
      send({ type: 'studio:ready' });
    };
    tracker.widgetAdded.connect((_, panel) => {
      void setup(panel);
    });
    if (tracker.currentWidget) void setup(tracker.currentWidget);
    window.addEventListener('message', (event) => {
      void saveBeforeNavigate(event, { tracker, config, send });
    });
  },
};

export default [plugin, environmentPlugin];

async function saveBeforeNavigate(
  event: MessageEvent,
  context: {
    tracker: INotebookTracker;
    config: { parentOrigin: string };
    send: (data: object) => void;
  },
) {
  const { tracker, config, send } = context;

  if (
    event.origin !== config.parentOrigin ||
    event.source !== window.parent ||
    event.data?.type !== 'studio:save' ||
    typeof event.data.id !== 'string'
  )
    return;
  const panel = tracker.currentWidget;
  try {
    if (!panel) throw new Error('No active notebook');
    await panel.context.save();
    send({ type: 'studio:saved', id: event.data.id, success: true });
  } catch {
    send({ type: 'studio:saved', id: event.data.id, success: false });
  }
}
