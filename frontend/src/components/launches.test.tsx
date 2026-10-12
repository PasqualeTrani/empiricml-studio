import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import {
  openEditor,
  add,
  confirm,
  mode,
  choose,
  editModel,
} from './canvasTestUtils';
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
  mode('Esperimento Baseline');
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/base-experiments'))?.body,
  ).toMatchObject({ features: ['x'], classificationThreshold: 0.5, steps: [] });
});
it('keeps fixed parameters and ordered multi-run values without rerunning preview', async () => {
  const { calls, added } = await openEditor();
  add('Features', 'x');
  mode('Esperimento Multiplo');
  add('Algoritmo', 'XGBoost');
  choose('n_estimators', '42');
  choose('Parametro da variare', 'n_estimators');
  choose('Valore 1', '100');
  choose('Valore 2', '100');
  confirm();
  expect(
    screen.getByRole('button', { name: /Lancia Esperimento/ }),
  ).toHaveProperty('disabled', true);
  editModel();
  choose('Valore 2', '200');
  confirm();
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/multi-run-experiments'))?.body,
  ).toMatchObject({
    parameter: 'n_estimators',
    values: [100, 200],
    configuration: {
      hyperparameters: { n_estimators: 42 },
      earlyStopping: false,
      classificationThreshold: 0.5,
    },
  });
  expect(calls.filter((c) => c.path.endsWith('/previews'))).toHaveLength(1);
});
it('configures structured HPO, excludes locked parameters and preserves settings after cancellation', async () => {
  const { calls, added } = await openEditor();
  add('Features', 'x');
  mode('HPO');
  add('Algoritmo', 'XGBoost');
  fireEvent.click(
    screen.getByRole('button', { name: 'Aggiungi parametro HPO' }),
  );
  choose('Parametro HPO 1', 'interaction_constraints');
  choose('Candidati HPO 1', '[[[0,1]],[[0],[1]]]');
  expect(
    within(screen.getByLabelText('Parametro HPO 1')).queryByRole('option', {
      name: 'n_jobs',
    }),
  ).toBeNull();
  choose('Tipo di ricerca', 'random');
  choose('Numero di prove', '1');
  choose('Metrica HPO', 'MAE');
  confirm();
  editModel();
  choose('Numero di prove', '2');
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  fireEvent.click(screen.getByRole('button', { name: /Lancia Esperimento/ }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/hpo-experiments'))?.body,
  ).toMatchObject({
    searchType: 'random',
    numSamples: 1,
    primaryMetric: 'MAE',
    parameterGrid: { interaction_constraints: [[[0, 1]], [[0], [1]]] },
    configuration: { earlyStopping: false, classificationThreshold: 0.5 },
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
    calls.find((c) => c.path.endsWith('/experiments'))?.body,
  ).toMatchObject({
    baselinePresetId: 'linear_regression_base',
    earlyStopping: false,
    classificationThreshold: 0.5,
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
    fetch.mock.calls.filter(([path]) => String(path).endsWith('/experiments')),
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
