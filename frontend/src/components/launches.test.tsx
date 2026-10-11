import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CreateExperimentModal } from './CreateExperimentModal';
import { Catalog, EditorConfiguration, Laboratory } from '../types/empiric';
import { emptyConfiguration } from '../hooks/usePipelineEditor';

const catalog: Catalog = {
  models: {
    XGBoost: [
      {
        name: 'n_estimators',
        type: 'JSON',
        default: null,
        required: false,
        description: '',
      },
      {
        name: 'interaction_constraints',
        type: 'JSON',
        default: null,
        required: false,
        description: '',
        advanced: true,
      },
      {
        name: 'n_jobs',
        type: 'JSON',
        default: 2,
        required: false,
        description: '',
        editable: false,
      },
    ],
    KNN: [],
  },
  baselines: [
    {
      id: 'linear_regression_base',
      modelAlgorithm: 'LinearRegression',
      version: '0.2.2',
      preprocessing: [{ name: 'StandardScaler', parameters: {} }],
    },
  ],
  modelMetadata: { XGBoost: { earlyStopping: true } },
  transformers: [],
  metrics: [],
  validationMethods: [],
};
const lab = {
  id: 'lab',
  metrics: ['RMSE', 'MAE'],
  cvFolds: 2,
  datasetId: 'data',
  problem: 'regression',
  targetVariable: 'y',
} as Laboratory;

afterEach(() => vi.unstubAllGlobals());

async function openEditor() {
  const drafts: { id: string; configuration: EditorConfiguration }[] = [
    {
      id: 'old',
      configuration: { ...emptyConfiguration(), name: 'Old draft' },
    },
  ];
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      const body = options.body ? JSON.parse(String(options.body)) : undefined;
      if (body) calls.push({ path, body });
      let data: unknown = [];
      if (path.includes('/catalogs')) data = catalog;
      if (path.includes('/datasets/'))
        data = { columns: [{ name: 'x', type: 'Float64' }] };
      if (path.endsWith('/pipelines')) {
        if (body) {
          const draft = { id: String(drafts.length), configuration: body };
          drafts.push(draft);
          data = draft;
        } else data = [...drafts];
      }
      if (path.endsWith('/previews')) data = { id: 'preview' };
      if (path.includes('/jobs/'))
        data = {
          status: 'completed',
          result: {
            steps: [],
            columns: [{ name: 'x', type: 'Float64' }],
            invalidFeatures: [],
            blockedStep: null,
          },
        };
      if (path.endsWith('-experiments'))
        data = {
          launchId: 'launch',
          experiments: [{ id: 'one' }, { id: 'two' }],
        };
      if (path.endsWith('/experiments')) data = { id: 'single' };
      return { ok: true, status: 200, json: async () => data };
    }),
  );
  const added = vi.fn();
  render(
    <CreateExperimentModal
      isOpen
      laboratory={lab}
      onClose={vi.fn()}
      onAddExperiment={added}
    />,
  );
  await screen.findByText('Anteprima pronta');
  const picker = screen.getByRole('group', { name: 'Feature del modello' });
  fireEvent.click(
    within(picker).getByRole('button', { name: /Seleziona feature/ }),
  );
  fireEvent.click(within(picker).getByRole('checkbox', { name: 'x' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  return { calls, drafts, added };
}
function choose(label: string, value: string) {
  fireEvent.change(
    label === 'Modello'
      ? screen.getByRole('combobox', { name: label })
      : screen.getByLabelText(label, { exact: true }),
    { target: { value } },
  );
}

it('submits baseline shared settings without model controls and restores baseline drafts', async () => {
  const { calls, drafts, added } = await openEditor();
  choose('Modalità esperimento', 'baseline');
  expect(screen.queryByRole('combobox', { name: 'Modello' })).toBeNull();
  expect(
    screen.queryByRole('group', { name: 'Parametri del modello' }),
  ).toBeNull();
  expect(screen.getByText(/StandardScaler/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Salva bozza' }));
  await screen.findByText('Bozza salvata.');
  expect(drafts[1].configuration.editor?.mode).toBe('baseline');
  choose('Modalità esperimento', 'single');
  choose('Bozze salvate', '1');
  expect(
    (screen.getByLabelText('Modalità esperimento') as HTMLSelectElement).value,
  ).toBe('baseline');
  fireEvent.click(screen.getByRole('button', { name: 'Avvia 10 esperimenti' }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(calls.find((c) => c.path.endsWith('/base-experiments'))?.body).toEqual(
    {
      targetTransform: null,
      name: 'Esperimento senza nome',
      description: '',
      steps: [],
      features: ['x'],
      classificationThreshold: 0.5,
    },
  );
});

it('keeps the fixed parameter, orders independent values and avoids extra previews', async () => {
  const { calls, added } = await openEditor();
  choose('n_estimators', '42');
  choose('Modalità esperimento', 'multi-run');
  choose('Parametro da variare', 'n_estimators');
  expect(
    screen.getByLabelText('n_estimators').closest('fieldset')?.disabled,
  ).toBe(true);
  const start = screen.getByRole('button', { name: 'Avvia 2 esperimenti' });
  expect((start as HTMLButtonElement).disabled).toBe(true);
  choose('Valore 1', '100');
  choose('Valore 2', '100');
  expect((start as HTMLButtonElement).disabled).toBe(true);
  choose('Valore 2', '200');
  fireEvent.click(screen.getByRole('button', { name: 'Aggiungi valore' }));
  choose('Valore 3', '300');
  choose('Modalità esperimento', 'single');
  expect(
    (screen.getByLabelText('n_estimators') as HTMLInputElement).value,
  ).toBe('42');
  choose('Modalità esperimento', 'multi-run');
  fireEvent.click(screen.getByRole('button', { name: 'Avvia 3 esperimenti' }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  expect(
    calls.find((c) => c.path.endsWith('/multi-run-experiments'))?.body,
  ).toMatchObject({
    parameter: 'n_estimators',
    values: [100, 200, 300],
    configuration: { hyperparameters: { n_estimators: 42 } },
  });
  expect(calls.filter((c) => c.path.endsWith('/previews'))).toHaveLength(1);
  expect(
    calls.find((c) => c.path.endsWith('/previews'))?.body,
  ).not.toHaveProperty('editor');
});

it('restores structured advanced values, resets on model change and loads legacy drafts as single', async () => {
  const { drafts } = await openEditor();
  choose('Modalità esperimento', 'multi-run');
  choose('Parametro da variare', 'interaction_constraints');
  expect(
    within(screen.getByLabelText('Parametro da variare')).queryByRole(
      'option',
      { name: 'n_jobs' },
    ),
  ).toBeNull();
  choose('Valore 1', '[[0,1]]');
  choose('Valore 2', '[[0],[1]]');
  fireEvent.click(screen.getByRole('button', { name: 'Salva bozza' }));
  await screen.findByText('Bozza salvata.');
  expect(drafts[1].configuration.editor?.values).toEqual([
    [[0, 1]],
    [[0], [1]],
  ]);
  choose('Modello', 'KNN');
  expect(
    (screen.getByLabelText('Parametro da variare') as HTMLSelectElement).value,
  ).toBe('');
  choose('Bozze salvate', '1');
  expect((screen.getByLabelText('Valore 2') as HTMLInputElement).value).toBe(
    '[[0],[1]]',
  );
  choose('Bozze salvate', 'old');
  expect(
    (screen.getByLabelText('Modalità esperimento') as HTMLSelectElement).value,
  ).toBe('single');
});

it('saves HPO drafts, counts evaluations, excludes locked parameters and submits an independent search', async () => {
  const { calls, drafts, added } = await openEditor();
  choose('n_estimators', '42');
  choose('Modalità esperimento', 'hpo');
  fireEvent.click(
    screen.getByRole('button', { name: 'Aggiungi parametro HPO' }),
  );
  choose('Parametro HPO 1', 'n_estimators');
  choose('Candidati HPO 1', '[2,4]');
  expect(
    within(screen.getByLabelText('Parametro HPO 1')).queryByRole('option', {
      name: 'n_jobs',
    }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Aggiungi parametro HPO' }),
  );
  choose('Parametro HPO 2', 'interaction_constraints');
  choose('Candidati HPO 2', '[[[0,1]],[[0],[1]]]');
  expect(
    screen.getByText(
      '4 combinazioni · 4 esperimenti · 8 valutazioni sui fold.',
    ),
  ).toBeTruthy();
  choose('Tipo di ricerca', 'random');
  expect(
    (screen.getByLabelText('Numero di prove') as HTMLInputElement).value,
  ).toBe('4');
  choose('Numero di prove', '3');
  choose('Metrica HPO', 'MAE');
  fireEvent.click(screen.getByRole('button', { name: 'Salva bozza' }));
  await screen.findByText('Bozza salvata.');
  expect(drafts[1].configuration.editor?.hpo?.parameters).toHaveLength(2);
  choose('Modello', 'KNN');
  expect(screen.queryByLabelText('Parametro HPO 1')).toBeNull();
  choose('Bozze salvate', '1');
  choose('Modalità esperimento', 'single');
  expect(
    (screen.getByLabelText('n_estimators') as HTMLInputElement).value,
  ).toBe('42');
  choose('Modalità esperimento', 'hpo');
  fireEvent.click(screen.getByRole('button', { name: 'Avvia 3 esperimenti' }));
  await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
  const body = calls.find((call) =>
    call.path.endsWith('/hpo-experiments'),
  )?.body;
  expect(body).toMatchObject({
    searchType: 'random',
    numSamples: 3,
    randomSeed: 0,
    primaryMetric: 'MAE',
    parameterGrid: {
      n_estimators: [2, 4],
      interaction_constraints: [[[0, 1]], [[0], [1]]],
    },
    configuration: { hyperparameters: { n_estimators: 42 }, features: ['x'] },
  });
  expect(body?.configuration).not.toHaveProperty('editor');
  expect(calls.filter((call) => call.path.endsWith('/previews'))).toHaveLength(
    1,
  );
});
