import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { openEditor, add, confirm, choose, editModel } from './canvasTestUtils';
vi.setConfig({ testTimeout: 15000 });
afterEach(() => vi.unstubAllGlobals());

it('launches baseline with shared features and a fixed threshold', async () => {
  const { calls, added } = await openEditor();
  add('Features', 'x');
  add('Features', 'x');
  expect(screen.queryByRole('button', { name: 'Aggiungi y' })).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Aggiungi __studio_row_id__' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Aggiungi baseline' }));
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/experiment-batches'))?.body,
  ).toMatchObject({
    common: { features: ['x'], steps: [] },
    algorithms: [{ kind: 'baseline' }],
  });
});
it('keeps fixed parameters and ordered candidates without rerunning preview', async () => {
  const { calls, added } = await openEditor();
  add('Features', 'x');
  add('Algoritmi', 'XGBoost');
  choose('Modalità n_estimators', 'list');
  choose('n_estimators candidato 1', '100');
  fireEvent.click(
    screen.getByRole('button', { name: 'Aggiungi candidato n_estimators' }),
  );
  choose('n_estimators candidato 2', '100');
  confirm();
  expect(screen.getByRole('dialog', { name: 'XGBoost' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('distinti');
  choose('n_estimators candidato 2', '200');
  confirm();
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/experiment-batches'))?.body,
  ).toMatchObject({
    algorithms: [
      {
        hyperparameters: {},
        search: {
          parameterGrid: { n_estimators: [100, 200] },
          searchType: 'grid',
          primaryMetric: null,
        },
      },
    ],
  });
  expect(calls.filter((c) => c.path.endsWith('/previews'))).toHaveLength(1);
});
it('configures structured candidates and preserves search after cancellation', async () => {
  const { calls, added } = await openEditor();
  add('Features', 'x');
  add('Algoritmi', 'XGBoost');
  fireEvent.click(screen.getByText('Parametri avanzati'));
  choose('Modalità interaction_constraints', 'list');
  choose('interaction_constraints candidato 1', '[[0,1]]');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Aggiungi candidato interaction_constraints',
    }),
  );
  choose('interaction_constraints candidato 2', '[[0],[1]]');
  expect(screen.getByLabelText('n_jobs')).toHaveProperty('disabled', true);
  choose('Tipo di ricerca', 'random');
  choose('Numero di prove', '1');
  expect(screen.queryByLabelText('Metrica HPO')).toBeNull();
  confirm();
  editModel();
  choose('Numero di prove', '2');
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/experiment-batches'))?.body,
  ).toMatchObject({
    algorithms: [
      {
        search: {
          searchType: 'random',
          numSamples: 1,
          primaryMetric: null,
          parameterGrid: { interaction_constraints: [[[0, 1]], [[0], [1]]] },
        },
      },
    ],
  });
});
it('normalizes historical settings in derived launches without losing baseline recipes', async () => {
  const { calls, added } = await openEditor({
    ...emptyConfiguration(),
    modelAlgorithm: 'LinearRegression',
    baselinePresetId: 'linear_regression_base',
    features: ['x'],
    earlyStopping: true,
    classificationThreshold: 0.9,
  });
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/experiment-batches'))?.body,
  ).toMatchObject({
    algorithms: [{ baselinePresetId: 'linear_regression_base' }],
    common: { features: ['x'] },
  });
});

it('blocks unavailable features and requires an algorithm outside baseline', async () => {
  await openEditor({
    ...emptyConfiguration(),
    features: ['missing'],
    modelAlgorithm: 'XGBoost',
  });
  expect(screen.getByText('Non disponibile')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: /Lancia Esperimento/ }),
  ).toHaveProperty('disabled', true);
});

it('keeps the configuration after a failed request and prevents duplicate pending launches', async () => {
  const { close } = await openEditor({
    ...emptyConfiguration(),
    modelAlgorithm: 'XGBoost',
    features: ['x'],
    name: 'Retry me',
  });
  let reject!: (error: Error) => void;
  const pending = new Promise((_resolve, fail) => {
    reject = fail;
  });
  const fetch = vi.mocked(globalThis.fetch);
  fetch.mockImplementationOnce(() => pending as Promise<Response>);
  const button = screen.getByRole('button', { name: /Lancia Esperimento/ });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(button).toHaveProperty('disabled', true);
  expect(
    fetch.mock.calls.filter(([path]) =>
      String(path).endsWith('/experiment-batches'),
    ),
  ).toHaveLength(1);
  reject(new Error('Unavailable'));
  await screen.findByText(/Unavailable/);
  expect(screen.getByLabelText('Nome esperimento')).toHaveProperty(
    'value',
    'Retry me',
  );
  expect(close).not.toHaveBeenCalled();
  expect(button).toHaveProperty('disabled', false);
});

it('clears the historical HPO metric when launching a derived configuration', async () => {
  const { calls, added } = await openEditor({
    ...emptyConfiguration(),
    modelAlgorithm: 'XGBoost',
    features: ['x'],
    editor: {
      mode: 'hpo',
      parameter: '',
      values: [],
      hpo: {
        parameters: [{ name: 'n_estimators', values: [2, 4] }],
        searchType: 'grid',
        randomSeed: 0,
        primaryMetric: 'MAE',
      },
    },
  });
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/experiment-batches'))?.body,
  ).toMatchObject({ algorithms: [{ search: { primaryMetric: null } }] });
});
