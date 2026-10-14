import { fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { CreateExperimentModal } from './CreateExperimentModal';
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
  render(
    <CreateExperimentModal
      laboratory={{ ...laboratory, problem }}
      initialConfiguration={initialConfiguration}
      onClose={close}
      onAddExperiment={added}
    />,
  );
  await screen.findByText('Anteprima pronta', {}, { timeout: 5000 });
  return { calls, added, close };
}
export function choose(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), {
    target: { value },
  });
}
export function add(kind: string, name: string) {
  fireEvent.click(screen.getByRole('button', { name: `Aggiungi ${kind}` }));
  fireEvent.doubleClick(screen.getByRole('button', { name }));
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
export function editModel() {
  fireEvent.click(
    within(screen.getByRole('region', { name: 'Algoritmi' })).getByRole(
      'button',
      { name: 'Modifica' },
    ),
  );
}
