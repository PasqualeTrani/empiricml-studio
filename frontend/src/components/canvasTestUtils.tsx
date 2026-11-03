import { experimentLabel } from './experimentLabels';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { ExperimentEditorPage } from './ExperimentEditorPage';
import { Catalog, EditorConfiguration, Laboratory } from '../types/empiric';

export const catalog: Catalog = {
  models: {
    XGBoost: [
      {
        name: 'n_estimators',
        type: 'int',
        default: 100,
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
        type: 'int',
        default: 2,
        required: false,
        description: '',
        editable: false,
      },
    ],
    KNN: [],
    CatBoost: [
      {
        name: 'monotone_constraints',
        type: 'JSON',
        default: null,
        required: false,
        description: '',
        advanced: true,
      },
    ],
  },
  transformers: ['SimpleImputer', 'StandardScaler'].map((name) => ({
    name,
    description: '',
    parameters: [
      {
        name: 'features',
        type: 'list[str]',
        required: true,
        default: null,
        description: '',
      },
      {
        name: 'suffix',
        type: 'str',
        required: false,
        default: '',
        description: '',
      },
    ],
  })),
  baselines: [
    {
      id: 'linear_regression_base',
      modelAlgorithm: 'LinearRegression',
      version: '0.2.3',
      preprocessing: [{ name: 'StandardScaler', parameters: {} }],
    },
  ],
  targetTransforms: [
    { name: 'Log1pTarget', domain: 'y > -1' },
    { name: 'SqrtTarget', domain: 'y >= 0' },
  ],
  metrics: [],
  validationMethods: [],
};
export const laboratory = {
  id: 'lab',
  datasetId: 'data',
  targetVariable: 'y',
  problem: 'regression',
  metrics: ['RMSE', 'MAE'],
  cvFolds: 2,
} as Laboratory;

// Exercise the real preview hook without waiting for its initialization debounce.
export async function initializePreview(initialize: () => void) {
  vi.useFakeTimers();
  try {
    initialize();
    // Flush resource loading so the hook schedules its debounce before advancing.
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    screen.getByText('Anteprima pronta');
  } finally {
    vi.useRealTimers();
  }
}

export async function openEditor(
  initialConfiguration?: EditorConfiguration,
  problem: Laboratory['problem'] = 'regression',
) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      const body = options.body ? JSON.parse(String(options.body)) : undefined;
      calls.push({ path, body });
      let data: unknown = [];
      if (path.includes('/catalogs')) data = catalog;
      const columns = [
        { name: 'x', type: 'Float64' },
        { name: 'y', type: 'Float64' },
        { name: '__studio_row_id__', type: 'UInt64' },
      ];
      if (path.includes('/datasets/')) data = { columns };
      if (path.endsWith('/previews')) data = { id: 'preview' };
      if (path.includes('/jobs/'))
        data = {
          status: 'completed',
          result: {
            steps: [],
            columns,
            invalidFeatures: [],
            blockedStep: null,
          },
        };
      if (path.endsWith('/experiment-batches'))
        data = { experiments: [{ id: 'one' }, { id: 'two' }] };
      if (path.endsWith('/experiments')) data = { id: 'single' };
      return { ok: true, status: 200, json: async () => data };
    }),
  );
  const added = vi.fn(),
    close = vi.fn();
  await initializePreview(() => {
    render(
      <ExperimentEditorPage
        laboratory={{ ...laboratory, problem }}
        initialConfiguration={initialConfiguration}
        onClose={close}
        onAddExperiment={added}
      />,
    );
  });
  return { calls, added, close };
}
export function choose(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), {
    target: { value },
  });
}
export function openCatalog(kind: string) {
  const catalog = within(screen.getByRole('complementary'));
  const back = catalog.getByRole('button', { name: 'Tutte le categorie' });
  if (!back.hasAttribute('disabled')) fireEvent.click(back);
  fireEvent.click(catalog.getByRole('button', { name: kind }));
}
export function add(kind: string, name: string) {
  openCatalog(kind);
  fireEvent.click(
    within(screen.getByRole('complementary')).getByRole('button', {
      name: kind === 'Features' ? name : experimentLabel(name),
    }),
  );
}
export function confirm() {
  fireEvent.click(
    within(screen.getAllByRole('dialog').at(-1)!).getByRole('button', {
      name: 'Conferma',
    }),
  );
}
export function mode(name: string) {
  fireEvent.click(screen.getByRole('tab', { name }));
}
export function editModel(index = 0) {
  fireEvent.keyDown(
    within(screen.getByLabelText('Canvas esperimento'))
      .getAllByRole('button')
      .filter((button) => button.classList.contains('slot-model'))[index],
    { key: 'Enter' },
  );
}
export function addBaseline() {
  add('Algoritmi', 'Baseline native');
  confirm();
}
export function removeBaseline() {
  fireEvent.keyDown(
    within(screen.getByLabelText('Canvas esperimento')).getByRole('button', {
      name: 'Baseline Native',
    }),
    { key: 'Enter' },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Rimuovi passaggio' }));
}
