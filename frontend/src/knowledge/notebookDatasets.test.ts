import { afterEach, expect, it, vi } from 'vitest';
import type { NotebookPanel } from '@jupyterlab/notebook';
import { datasetPanel } from '../../../notebook/extension/datasets';

vi.mock('@lumino/widgets', () => ({
  Widget: class {
    node = document.createElement('div');
    title = {};
    addClass(name: string) {
      this.node.classList.add(name);
    }
  },
}));
afterEach(() => vi.unstubAllGlobals());

it('inserts lazy code for the explicit current version and disables unavailable datasets', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        datasets: [
          {
            id: 'data',
            name: 'Numbers',
            currentVersionId: 'current',
            versions: [{ id: 'old' }, { id: 'current' }],
          },
          {
            id: 'empty',
            name: 'Pending',
            currentVersionId: null,
            versions: [],
          },
          {
            id: 'missing',
            name: 'Unavailable',
            currentVersionId: 'missing',
            versions: [{ id: 'old' }],
          },
        ],
      }),
    })),
  );
  const insertCell = vi.fn(),
    activate = vi.fn();
  const panel = {
    content: {
      model: { sharedModel: { insertCell } },
      activeCellIndex: 0,
      mode: 'command',
      activate,
    },
  };
  const widget = await datasetPanel('/', panel as unknown as NotebookPanel);
  const buttons = widget.node.querySelectorAll('button');
  expect(Array.from(buttons, (button) => button.textContent)).toEqual([
    'Numbers',
    'Pending',
    'Unavailable',
  ]);
  expect(widget.node.querySelectorAll('select')).toHaveLength(3);
  expect(buttons[1].disabled).toBe(true);
  expect(buttons[2].disabled).toBe(true);
  buttons[0].click();
  expect(insertCell).toHaveBeenCalledWith(
    1,
    expect.objectContaining({
      source:
        '# Numbers\nfrom studio_data import scan_dataset\n\ndf = scan_dataset("data", "current")',
    }),
  );
  expect(panel.content.activeCellIndex).toBe(1);
  expect(panel.content.mode).toBe('edit');
  expect(activate).toHaveBeenCalledOnce();
});
