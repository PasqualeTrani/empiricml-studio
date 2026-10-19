import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ExperimentDetailPage } from './ExperimentDetailPage';
import { FeatureAnalysisDialog } from './FeatureAnalysisDialog';
import { ExperimentFeatureAnalysis } from './ExperimentFeatureAnalysis';
import { LaboratoryDetailView } from './LaboratoryDetailView';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { Experiment, Laboratory, Project } from '../types/empiric';

const source = {
  id: 'source',
  name: 'Source',
  status: 'completed',
  nativeExperimentId: 1,
  configuration: { ...emptyConfiguration(), features: ['x', 'z'] },
} as Experiment;
const laboratory = {
  projectId: 'project',
  description: '',
  createdAt: '',
  updatedAt: '',
  datasetId: 'data',
  datasetName: 'Data',
  targetVariable: 'y',
  problem: 'regression',
  validationMethod: 'KFold',
  cvFolds: 2,
  comparisonMode: 'threshold',
  comparisonDetail: '',
  id: 'lab',
  name: 'Lab',
  metrics: ['RMSE'],
  experiments: [source],
  results: {
    columns: [{ name: 'name', type: 'String' }],
    rows: [{ name: 'Source', experiment_id: 1 }],
  },
} as Laboratory;
const response = (data: unknown) => ({ ok: true, json: async () => data });
const job = {
  id: 'job',
  experimentId: 'source',
  status: 'completed',
  name: 'Source',
  metric: 'RMSE',
  nIters: 5,
  createdAt: '2026-10-16T10:00:00Z',
  analysisMode: 'saved-folds',
  result: {
    features: [{ feature: 'x', mean: -2, folds: [-2, null], finiteFolds: 1 }],
  },
};
afterEach(() => vi.unstubAllGlobals());

it('shows actions only for a selected completed experiment and opens a fixed-source dialog', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response([])),
  );
  const inspect = vi.fn();
  render(
    <LaboratoryDetailView
      project={{ id: 'project', name: 'Project' } as Project}
      laboratory={laboratory}
      onBack={vi.fn()}
      onOpenNewExperiment={vi.fn()}
      onInspectExperiment={inspect}
    />,
  );
  expect(
    screen.queryByRole('button', { name: 'Importanza delle feature' }),
  ).toBeNull();
  expect(
    screen.queryByRole('region', { name: 'Importanza delle feature' }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Seleziona esperimento Source' }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Importanza delle feature' }),
  );
  expect(
    screen.getByRole('dialog', { name: 'Importanza delle feature' }),
  ).toBeTruthy();
  expect(screen.getByLabelText('Permutazioni per feature')).toHaveProperty(
    'value',
    '5',
  );
  expect(screen.queryByRole('combobox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  expect(screen.getByRole('checkbox')).toHaveProperty('checked', true);
  expect(inspect).not.toHaveBeenCalled();
});

it('validates iterations, prevents duplicate submissions and opens the submitted job', async () => {
  let finish: (value: unknown) => void = () => {};
  const fetch = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetch);
  const started = vi.fn();
  render(
    <FeatureAnalysisDialog
      experiment={source}
      laboratory={laboratory}
      kind="feature-selections"
      onClose={vi.fn()}
      onStarted={started}
    />,
  );
  const input = screen.getByLabelText('Permutazioni per feature');
  fireEvent.change(input, { target: { value: '101' } });
  fireEvent.submit(input.closest('form')!);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '3' } });
  fireEvent.submit(input.closest('form')!);
  fireEvent.submit(input.closest('form')!);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    '/api/v1/laboratories/lab/feature-selections',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ experimentId: 'source', nIters: 3 }),
    }),
  );
  await act(async () => finish(response(job)));
  expect(started).toHaveBeenCalledWith({
    kind: 'feature-selections',
    jobId: 'job',
  });
});

it('loads the latest persisted analysis, keeps historical runs accessible and never posts', async () => {
  const older = {
    ...job,
    id: 'older',
    createdAt: '2026-10-15T10:00:00Z',
    analysisMode: undefined,
  };
  const fetch = vi.fn(async (path: string) =>
    response(
      path.includes('/jobs/')
        ? path.endsWith('/older')
          ? older
          : job
        : [older, job],
    ),
  );
  vi.stubGlobal('fetch', fetch);
  render(
    <ExperimentFeatureAnalysis experiment={source} laboratory={laboratory} />,
  );
  await screen.findByRole('table', {
    name: 'Importanza delle feature: media e valori per fold',
  });
  expect(screen.getByText(/Storica con riaddestramento/)).toBeTruthy();
  expect(screen.getAllByText(/Modelli salvati/).length).toBeGreaterThan(0);
  expect(fetch).toHaveBeenCalledWith(
    '/api/v1/laboratories/lab/feature-importances?experimentId=source',
    expect.anything(),
  );
  expect(fetch).toHaveBeenCalledWith('/api/v1/jobs/job', expect.anything());
  fireEvent.click(
    screen.getByRole('button', { name: 'Cronologia importanza' }),
  );
  fireEvent.click(screen.getByRole('button', { name: /2026-10-15/ }));
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith('/api/v1/jobs/older', expect.anything()),
  );
  expect(fetch.mock.calls.every(([path]) => !path.includes('POST'))).toBe(true);
});

it('ignores obsolete history when switching experiments', async () => {
  let finish: (value: unknown) => void = () => {};
  const fetch = vi.fn(async (path: string) =>
    path.includes('experimentId=source')
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : response([]),
  );
  vi.stubGlobal('fetch', fetch);
  const view = render(
    <ExperimentFeatureAnalysis
      key="source"
      experiment={source}
      laboratory={laboratory}
    />,
  );
  view.rerender(
    <ExperimentFeatureAnalysis
      key="other"
      experiment={{ ...source, id: 'other' }}
      laboratory={laboratory}
    />,
  );
  await act(async () => finish(response([job])));
  await screen.findByText('Nessuna elaborazione per questo esperimento.');
  expect(fetch.mock.calls.some(([path]) => path.includes('/jobs/'))).toBe(
    false,
  );
});

it('shows saved selection progress and opens intermediate experiments', async () => {
  const child = { ...source, id: 'child', name: 'Reduced' };
  const progress = {
    initial: ['x', 'z'],
    retained: ['x'],
    removed: ['z'],
    phase: 'completed',
    conclusion: 'no-removal',
    finalExperimentId: 'child',
    steps: [
      {
        experimentId: 'child',
        importanceId: 'importance',
        removed: ['z'],
        retained: ['x'],
      },
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      response(path.includes('/jobs/') ? { ...job, progress } : [job]),
    ),
  );
  const inspect = vi.fn();
  render(
    <ExperimentFeatureAnalysis
      experiment={source}
      laboratory={{ ...laboratory, experiments: [source, child] }}
      initialFocus={{ kind: 'feature-selections', jobId: 'job' }}
      onInspect={inspect}
    />,
  );
  await screen.findByText('Feature eliminate: z');
  fireEvent.click(screen.getAllByRole('button', { name: 'Reduced' })[0]);
  expect(inspect).toHaveBeenCalledWith(child);
  expect(
    screen.queryByRole('button', { name: 'Usa queste feature' }),
  ).toBeNull();
});

it('keeps the dialog open on errors and allows correction and retry', async () => {
  const fetch = vi.fn(async () => ({
    ok: false,
    json: async () => ({ detail: 'Source artifacts unavailable' }),
  }));
  vi.stubGlobal('fetch', fetch);
  const close = vi.fn();
  const started = vi.fn();
  render(
    <FeatureAnalysisDialog
      experiment={source}
      laboratory={laboratory}
      kind="feature-importances"
      onClose={close}
      onStarted={started}
    />,
  );
  const input = screen.getByLabelText('Permutazioni per feature');
  await waitFor(() => expect(document.activeElement).toBe(input));
  fireEvent.submit(input.closest('form')!);
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Source artifacts unavailable',
  );
  expect(close).not.toHaveBeenCalled();
  expect(started).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Avvia analisi' })).toHaveProperty(
    'disabled',
    false,
  );
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});

it.each(['training', 'importance'])(
  'keeps the current experiment reachable after failure during %s',
  async (phase) => {
    const child = { ...source, id: 'child', name: 'Reduced' };
    const progress = {
      initial: ['x', 'z'],
      retained: ['x'],
      removed: ['z'],
      phase,
      currentExperimentId: 'child',
      steps: [],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) =>
        response(
          path.includes('/jobs/')
            ? {
                ...job,
                status: 'failed',
                error: 'Interrupted step',
                progress,
                result: null,
              }
            : [job],
        ),
      ),
    );
    const inspect = vi.fn();
    render(
      <ExperimentFeatureAnalysis
        experiment={source}
        laboratory={{ ...laboratory, experiments: [source, child] }}
        initialFocus={{ kind: 'feature-selections', jobId: 'job' }}
        onInspect={inspect}
      />,
    );
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Reduced' }));
    expect(inspect).toHaveBeenCalledWith(child);
  },
);

it('focuses the requested analysis when opening experiment details after submission', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      response(path.includes('/jobs/') ? job : [job]),
    ),
  );
  render(
    <ExperimentDetailPage
      experiment={source}
      laboratory={laboratory}
      initialAnalysis={{ kind: 'feature-importances', jobId: 'job' }}
      onClose={vi.fn()}
    />,
  );
  const tab = screen.getByRole('button', {
    name: 'Cronologia importanza',
  });
  await waitFor(() => expect(document.activeElement).toBe(tab));
});

it.each([
  [
    'Importanza delle feature',
    'Avvia analisi',
    'Cronologia importanza',
    'feature-importances',
  ],
  [
    'Selezione automatica delle feature',
    'Avvia selezione',
    'Cronologia selezioni',
    'feature-selections',
  ],
])(
  'starts %s from the detail page and opens its history',
  async (action, submit, history, kind) => {
    const fetch = vi.fn(async (path: string, options: RequestInit) =>
      response(options.method === 'POST' || path.includes('/jobs/') ? job : []),
    );
    vi.stubGlobal('fetch', fetch);
    render(
      <ExperimentDetailPage
        experiment={source}
        laboratory={laboratory}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: action }));
    expect(screen.getByRole('dialog', { name: action })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: submit }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(fetch).toHaveBeenCalledWith(
      `/api/v1/laboratories/lab/${kind}`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ experimentId: 'source', nIters: 5 }),
      }),
    );
    expect(
      screen
        .getByRole('button', { name: history })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  },
);
