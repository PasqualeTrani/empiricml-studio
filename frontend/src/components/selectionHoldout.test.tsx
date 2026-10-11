import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AnalysisResults } from './AnalysisResults';
import { ExperimentAnalysisPanel } from './ExperimentAnalysisPanel';
import { CreateExperimentModal } from './CreateExperimentModal';
import { AnalysisJob, Laboratory } from '../types/empiric';
import { emptyConfiguration } from '../hooks/usePipelineEditor';

const laboratory = {
  id: 'lab',
  datasetId: 'train',
  problem: 'regression',
  metrics: ['RMSE'],
  experiments: [{ id: 'source', name: 'Source', status: 'completed' }],
} as Laboratory;
const draft = {
  ...emptyConfiguration(),
  name: 'Derived',
  features: ['x'],
  targetTransform: 'Log1pTarget',
  baselinePresetId: 'LinearRegression',
};
const job = {
  id: 'selection',
  name: 'Source',
  status: 'completed',
  createdAt: '2026-01-01T00:00:00Z',
  metric: 'RMSE',
  configuration: draft,
  versions: {},
  result: { initial: ['x', 'z'], retained: ['x'], removed: ['z'], draft },
} as AnalysisJob;
const response = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
afterEach(() => vi.unstubAllGlobals());

it('opens a derived draft only after an explicit action and blocks empty selections', () => {
  const use = vi.fn();
  const view = render(<AnalysisResults job={job} onUse={use} />);
  expect(use).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Usa queste feature' }));
  expect(use).toHaveBeenCalledWith(draft);
  view.rerender(
    <AnalysisResults
      job={{ ...job, result: { ...job.result, retained: [] } }}
      onUse={use}
    />,
  );
  expect(
    screen
      .getByRole('button', { name: 'Usa queste feature' })
      .hasAttribute('disabled'),
  ).toBe(true);
});

it('submits a selection and shows its persisted result', async () => {
  const fetch = vi.fn(async (path: string, options?: RequestInit) =>
    response(
      path.includes('/jobs/') || options?.method === 'POST' ? job : [job],
    ),
  );
  vi.stubGlobal('fetch', fetch);
  render(
    <ExperimentAnalysisPanel
      laboratory={laboratory}
      kind="feature-selections"
    />,
  );
  fireEvent.change(screen.getByLabelText('Permutazioni per feature'), {
    target: { value: '3' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Avvia selezione' }));
  await screen.findByRole('button', { name: 'Usa queste feature' });
  expect(fetch).toHaveBeenCalledWith(
    '/api/v1/laboratories/lab/feature-selections',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ experimentId: 'source', nIters: 3 }),
    }),
  );
});

it('preserves the derived configuration after asynchronous editor initialization', async () => {
  let finish: (value: unknown) => void = () => {};
  const delayed = new Promise((resolve) => {
    finish = resolve;
  });
  const fetch = vi.fn(async (path: string) =>
    path.includes('/catalogs')
      ? delayed
      : response(
          path.includes('/datasets/')
            ? { columns: [{ name: 'x', type: 'Float64' }] }
            : [],
        ),
  );
  vi.stubGlobal('fetch', fetch);
  render(
    <CreateExperimentModal
      isOpen
      laboratory={laboratory}
      initialConfiguration={draft}
      onClose={vi.fn()}
      onAddExperiment={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(
      (screen.getByLabelText('Nome esperimento') as HTMLInputElement).value,
    ).toBe('Derived'),
  );
  await act(async () =>
    finish(
      response({ models: { XGBoost: [] }, transformers: [], metrics: [] }),
    ),
  );
  expect(
    (screen.getByLabelText('Trasformazione del target') as HTMLSelectElement)
      .value,
  ).toBe('Log1pTarget');
  expect(
    (screen.getByLabelText('Nome esperimento') as HTMLInputElement).value,
  ).toBe('Derived');
  expect(screen.queryByLabelText('Modalità esperimento')).toBeNull();
  expect(fetch.mock.calls.some(([path]) => path.endsWith('/experiments'))).toBe(
    false,
  );
});

it('renders undefined external metrics without prediction controls', () => {
  render(
    <AnalysisResults
      job={{
        ...job,
        result: {
          metrics: [{ name: 'ROCAUC', cv: 0.7, train: 0.8, test: null }],
          native: { duration_train: 1, duration_inf: 0.1 },
        },
      }}
    />,
  );
  expect(screen.getByText('—')).toBeTruthy();
  expect(screen.getByText('Training del refit')).toBeTruthy();
  expect(screen.getByText('Tempo di training (s)')).toBeTruthy();
  expect(screen.getByText('0.1')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /previsioni/i })).toBeNull();
});
