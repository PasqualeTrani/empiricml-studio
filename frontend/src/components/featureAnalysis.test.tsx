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

it('enables actions only for a selected completed experiment and opens a fixed-source dialog', async () => {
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
    screen.getByRole('button', { name: 'Importanza delle feature' }),
  ).toHaveProperty('disabled', true);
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
    fireEvent.click(await screen.findByRole('button', { name: action }));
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
        .getAttribute('aria-expanded'),
    ).toBe('false');
  },
);

it.each(['queued', 'running', 'completed', 'failed', 'interrupted'])(
  'allows a new importance analysis only after terminal failure: %s',
  async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) =>
        response(
          path.includes('/jobs/') ? { ...job, status } : [{ ...job, status }],
        ),
      ),
    );
    render(
      <ExperimentDetailPage
        experiment={source}
        laboratory={laboratory}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('status')
          .some((node) => node.textContent?.includes('RMSE')),
      ).toBe(true),
    );
    const retry = status === 'failed' || status === 'interrupted';
    expect(
      !!screen.queryByRole('button', { name: 'Importanza delle feature' }),
    ).toBe(retry);
    expect(!!screen.queryByRole('alert')).toBe(retry);
    expect(screen.queryByText('Cronologia selezioni')).toBeNull();
    expect(screen.queryByText('Dettagli batch')).toBeNull();
    expect(screen.getByText('Elementi dell’esperimento')).toBeTruthy();
  },
);

it('does not enable importance while history is loading or unavailable', async () => {
  let finish!: (value: unknown) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    ),
  );
  render(
    <ExperimentFeatureAnalysis experiment={source} laboratory={laboratory} />,
  );
  expect(
    screen.queryByRole('button', { name: 'Importanza delle feature' }),
  ).toBeNull();
  await act(async () =>
    finish({
      ok: false,
      json: async () => ({ detail: 'History unavailable' }),
    }),
  );
  await screen.findByRole('alert');
  expect(
    screen.queryByRole('button', { name: 'Importanza delle feature' }),
  ).toBeNull();
});

it('keeps a submitted retry authoritative over stale history and delayed job details', async () => {
  let finish!: (value: unknown) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      if (options.method === 'POST') return response({ id: 'retry' });
      if (path.endsWith('/retry'))
        return new Promise((resolve) => {
          finish = resolve;
        });
      return response(
        path.includes('/jobs/')
          ? { ...job, status: 'failed' }
          : [{ ...job, status: 'failed' }],
      );
    }),
  );
  render(
    <ExperimentFeatureAnalysis experiment={source} laboratory={laboratory} />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Importanza delle feature' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Avvia analisi' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Importanza delle feature' }),
  ).toBeNull();
  await act(async () =>
    finish(
      response({
        ...job,
        id: 'retry',
        status: 'running',
        createdAt: '2026-10-17T00:00:00Z',
      }),
    ),
  );
  expect(
    screen.queryByRole('button', { name: 'Importanza delle feature' }),
  ).toBeNull();
});

it('starts selection without leaving the laboratory and shows generated experiments in its existing queue and results', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) =>
      response(
        path.endsWith('/catalogs')
          ? { metrics: [] }
          : options.method === 'POST'
            ? { id: 'selection' }
            : [],
      ),
    ),
  );
  const inspect = vi.fn();
  const props = {
    project: { name: 'Project' } as Project,
    laboratory,
    onBack: vi.fn(),
    onOpenNewExperiment: vi.fn(),
    onInspectExperiment: inspect,
  };
  const view = render(<LaboratoryDetailView {...props} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(
    screen.getByRole('button', { name: 'Selezione automatica delle feature' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Avvia selezione' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(inspect).not.toHaveBeenCalled();
  const child = {
    ...source,
    id: 'child',
    name: 'Reduced',
    status: 'queued' as const,
    nativeExperimentId: 2,
  };
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{ ...laboratory, experiments: [source, child] }}
    />,
  );
  expect(screen.getByRole('button', { name: 'Reduced' })).toBeTruthy();
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{
        ...laboratory,
        experiments: [source, { ...child, status: 'completed' }],
        results: {
          ...laboratory.results,
          rows: [
            ...laboratory.results.rows,
            { experiment_id: 2, name: 'Reduced' },
          ],
        },
      }}
    />,
  );
  expect(
    screen.getByRole('row', { name: 'Dettagli esperimento Reduced' }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('region', { name: 'Coda delle esecuzioni' }),
  ).toBeNull();
});

it('waits for verified history even when the initially focused job has failed', async () => {
  let finish!: (value: unknown) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path.includes('/jobs/'))
        return response({ ...job, status: 'failed' });
      return new Promise((resolve) => {
        finish = resolve;
      });
    }),
  );
  render(
    <ExperimentFeatureAnalysis
      experiment={source}
      laboratory={laboratory}
      initialFocus={{ kind: 'feature-importances', jobId: 'job' }}
    />,
  );
  await screen.findByRole('alert');
  expect(
    screen.queryByRole('button', { name: 'Importanza delle feature' }),
  ).toBeNull();
  await act(async () => finish(response([{ ...job, status: 'failed' }])));
  expect(
    await screen.findByRole('button', { name: 'Importanza delle feature' }),
  ).toBeTruthy();
});
