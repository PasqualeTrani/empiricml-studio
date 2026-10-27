import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ExperimentEditorPage } from './ExperimentEditorPage';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { laboratory, catalog, initializePreview } from './canvasTestUtils';

const configuration = {
  ...emptyConfiguration(),
  modelAlgorithm: 'LinearRegression',
  features: ['x'],
};
const source = {
  ...laboratory,
  bestExperimentId: 'reference',
  bestRevision: 1,
};
afterEach(() => vi.unstubAllGlobals());

function backend() {
  const bodies: {
    executionOptions: { autoUpdateBest: boolean; earlyStopping: boolean };
  }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      const columns = [{ name: 'x', type: 'Float64' }];
      let data: unknown = {};
      if (path.includes('/catalogs')) data = catalog;
      if (path.includes('/datasets/')) data = { columns };
      if (path.endsWith('/previews')) data = { id: 'preview' };
      if (path.includes('/jobs/'))
        data = {
          status: 'completed',
          result: {
            columns,
            steps: [],
            invalidFeatures: [],
            blockedStep: null,
          },
        };
      if (path.endsWith('/experiment-batches')) {
        bodies.push(JSON.parse(String(options?.body)));
        data = { experiments: [] };
      }
      return { ok: true, status: 200, json: async () => data };
    }),
  );
  return bodies;
}

it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])('submits independent options auto=%s stop=%s', async (auto, stop) => {
  const bodies = backend();
  await initializePreview(() =>
    render(
      <ExperimentEditorPage
        laboratory={source}
        initialConfiguration={configuration}
        onClose={vi.fn()}
        onAddExperiment={vi.fn()}
      />,
    ),
  );
  const update = screen.getByRole('checkbox', {
    name: 'Aggiornamento Automatico Best Esperimento',
  });
  const early = screen.getByRole('checkbox', { name: 'Early Stopping' });
  expect(update).toHaveProperty('checked', false);
  expect(early).toHaveProperty('checked', false);
  if (auto) fireEvent.click(update);
  if (stop) fireEvent.click(early);
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0].executionOptions).toEqual({
    autoUpdateBest: auto,
    earlyStopping: stop,
  });
});

it('hides and resets controls when Best disappears without resetting the pipeline', async () => {
  backend();
  const props = {
    laboratory: source,
    initialConfiguration: configuration,
    onClose: vi.fn(),
    onAddExperiment: vi.fn(),
  };
  const view = render(<ExperimentEditorPage {...props} />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('checkbox', { name: 'Early Stopping' }));
  view.rerender(
    <ExperimentEditorPage
      {...props}
      laboratory={{ ...source, bestExperimentId: null }}
    />,
  );
  expect(screen.queryByRole('checkbox', { name: 'Early Stopping' })).toBeNull();
  view.rerender(<ExperimentEditorPage {...props} />);
  expect(
    screen.getByRole('checkbox', { name: 'Early Stopping' }),
  ).toHaveProperty('checked', false);
  expect(screen.queryByText('Anteprima pipeline')).toBeNull();
});
