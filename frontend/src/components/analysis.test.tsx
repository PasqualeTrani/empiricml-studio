import { startExperiment } from '../hooks/experimentLaunch';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FeatureImportancePanel } from './FeatureImportancePanel';
import { ImportanceResults } from './ImportanceResults';
import { HpoLaunches } from './HpoLaunches';
import { hpoCounts } from './HpoSettings';
import { HpoSettings, Laboratory } from '../types/empiric';
import { emptyConfiguration } from '../hooks/usePipelineEditor';

const lab = {
  id: 'lab',
  metrics: ['RMSE', 'MAE'],
  experiments: [
    {
      id: 'source',
      name: 'Source',
      status: 'completed',
      configuration: {
        ...emptyConfiguration(),
        modelAlgorithm: 'XGBoost',
        features: ['x', 'x_sq'],
      },
    },
    { id: 'pending', name: 'Pending', status: 'running' },
  ],
} as Laboratory;
const job = {
  id: 'analysis',
  name: 'Source',
  experimentId: 'source',
  status: 'completed',
  metric: 'RMSE',
  nIters: 5,
  createdAt: '2026-01-01T00:00:00Z',
  result: {
    features: [
      { feature: 'x', mean: -5, finiteFolds: 1, folds: [-5, null] },
      { feature: 'x_sq', mean: null, finiteFolds: 0, folds: [null, null] },
    ],
  },
};
const response = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
afterEach(() => vi.unstubAllGlobals());

it('checks HPO bounds before launch', () => {
  const settings: HpoSettings = {
    parameters: [
      { name: 'a', values: [1, 2] },
      { name: 'b', values: [3, 4] },
    ],
    searchType: 'grid',
    randomSeed: 0,
    primaryMetric: 'RMSE',
  };
  expect(hpoCounts(settings)).toEqual({
    combinations: 4,
    trials: 4,
    valid: true,
  });
  expect(
    hpoCounts({
      ...settings,
      parameters: [
        { name: 'a', values: Array.from({ length: 257 }, (_, i) => i) },
      ],
    }).valid,
  ).toBe(false);
  expect(
    hpoCounts({ ...settings, searchType: 'random', numSamples: 5 }).valid,
  ).toBe(false);
  expect(
    hpoCounts({ ...settings, parameters: [{ name: 'a', values: [1, 1] }] })
      .valid,
  ).toBe(false);
});

it('shows negative and undefined importance with an accessible sortable table', () => {
  render(<ImportanceResults features={job.result.features} />);
  const table = screen.getByRole('table', { name: /Importanza delle feature/ });
  expect(within(table).getAllByText('-5.000%')).toHaveLength(2);
  expect(within(table).getAllByText('Non definito')).toHaveLength(4);
  expect(within(table).getByText('1 / 2')).toBeTruthy();
  fireEvent.click(within(table).getByRole('button', { name: 'Feature' }));
  expect(
    within(table)
      .getByRole('columnheader', { name: 'Feature' })
      .getAttribute('aria-sort'),
  ).toBe('ascending');
  expect(screen.getAllByRole('table')).toHaveLength(1);
});

it('submits an analysis, shows final features and reopens its persistent history', async () => {
  const fetch = vi.fn(async (path: string, options?: RequestInit) =>
    response(
      path.includes('/jobs/') ? job : options?.method === 'POST' ? job : [job],
    ),
  );
  vi.stubGlobal('fetch', fetch);
  render(<FeatureImportancePanel laboratory={lab} />);
  expect(screen.queryByRole('option', { name: 'Pending' })).toBeNull();
  expect(screen.getByText(/x, x_sq/)).toBeTruthy();
  expect(
    (screen.getByLabelText('Permutazioni per feature') as HTMLInputElement)
      .value,
  ).toBe('5');
  fireEvent.click(screen.getByRole('button', { name: 'Avvia analisi' }));
  await screen.findByRole('table');
  expect(
    fetch.mock.calls.find(([, options]) => options?.method === 'POST')?.[1]
      ?.body,
  ).toBe(JSON.stringify({ experimentId: 'source', nIters: 5 }));
  fireEvent.click(screen.getByRole('button', { name: /Source · 2026/ }));
  expect(screen.getByRole('table')).toBeTruthy();
});

it('ignores obsolete history and detail responses after laboratory or selection changes', async () => {
  let oldHistory: (value: unknown) => void = () => {};
  let oldDetail: (value: unknown) => void = () => {};
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) => {
      if (path.includes('/lab/'))
        return new Promise((resolve) => {
          oldHistory = resolve;
        });
      if (path.endsWith('/jobs/analysis'))
        return new Promise((resolve) => {
          oldDetail = resolve;
        });
      if (path.endsWith('/jobs/second'))
        return Promise.resolve(
          response({ ...job, name: 'Current', id: 'second' }),
        );
      return Promise.resolve(
        response([job, { ...job, name: 'Current', id: 'second' }]),
      );
    }),
  );
  const view = render(<FeatureImportancePanel key="lab" laboratory={lab} />);
  view.rerender(
    <FeatureImportancePanel key="next" laboratory={{ ...lab, id: 'next' }} />,
  );
  await screen.findByRole('button', { name: /Current · 2026/ });
  await act(async () => oldHistory(response([{ ...job, name: 'Obsolete' }])));
  expect(screen.queryByText(/Obsolete/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Source · 2026/ }));
  fireEvent.click(screen.getByRole('button', { name: /Current · 2026/ }));
  await screen.findByRole('table');
  await act(async () =>
    oldDetail(response({ ...job, name: 'Obsolete detail' })),
  );
  expect(screen.queryByText(/Obsolete detail/)).toBeNull();
});

it('presents HPO counts and provisional winners without asserting statistical significance', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      response([
        {
          launch: { id: 'launch', name: 'Search', primaryMetric: 'MAE' },
          total: 3,
          counts: {
            completed: 1,
            failed: 1,
            interrupted: 0,
            running: 1,
            queued: 0,
          },
          provisional: true,
          best: { experimentId: 'source', name: 'Source', score: 1.5 },
        },
      ]),
    ),
  );
  const inspect = vi.fn();
  render(<HpoLaunches laboratory={lab} onInspect={inspect} />);
  await waitFor(() =>
    expect(screen.getByText(/Migliore provvisorio/)).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Source' }));
  expect(inspect).toHaveBeenCalledWith(lab.experiments[0]);
  expect(screen.getByText(/non indica il superamento/)).toBeTruthy();
});

it('does not send inactive random-search limits in grid mode', async () => {
  const fetch = vi.fn(async () => response({ experiments: [] }));
  vi.stubGlobal('fetch', fetch);
  await startExperiment('lab', {
    ...emptyConfiguration(),
    modelAlgorithm: 'XGBoost',
    editor: {
      mode: 'hpo',
      parameter: '',
      values: [],
      hpo: {
        parameters: [{ name: 'n_estimators', values: [2, 4] }],
        searchType: 'grid',
        numSamples: 999,
        randomSeed: Number.NaN,
        primaryMetric: 'RMSE',
      },
    },
  });
  const options = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
  const body = JSON.parse(String(options.body));
  expect(body.algorithms[0].search).not.toHaveProperty('numSamples');
  expect(body.algorithms[0].search.randomSeed).toBe(0);
});
