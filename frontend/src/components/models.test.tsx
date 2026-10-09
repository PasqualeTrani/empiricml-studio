import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CreateExperimentModal } from './CreateExperimentModal';
import { ModelParameters } from './ModelSettings';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { Catalog, Configuration, Laboratory } from '../types/empiric';

const imputer = {
  transformer: 'SimpleImputer',
  parameters: { features: [], strategy: 'mean' },
};
const scaler = {
  transformer: 'StandardScaler',
  parameters: { features: [], suffix: '' },
};
const catalog: Catalog = {
  models: {
    XGBoost: [],
    LinearRegression: [],
    KNN: [],
    HistGradientBoosting: [],
  },
  modelMetadata: {
    XGBoost: { earlyStopping: true, suggestedSteps: [] },
    LinearRegression: {
      earlyStopping: false,
      suggestedSteps: [imputer, scaler],
    },
    KNN: { earlyStopping: false, suggestedSteps: [imputer, scaler] },
    HistGradientBoosting: { earlyStopping: true, suggestedSteps: [] },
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
    ],
  })),
  metrics: [],
  validationMethods: [],
};
const laboratory = {
  id: 'lab',
  datasetId: 'dataset',
  targetVariable: 'y',
  problem: 'regression',
} as Laboratory;

afterEach(() => vi.unstubAllGlobals());

async function editor() {
  const drafts: { id: string; configuration: Configuration }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      let data: unknown = [];
      if (path.includes('/catalogs')) data = catalog;
      if (path.includes('/datasets/'))
        data = { columns: [{ name: 'x', type: 'Float64' }] };
      if (path.endsWith('/pipelines')) {
        if (options.method === 'POST') {
          data = {
            id: 'draft',
            configuration: JSON.parse(String(options.body)),
          };
          drafts.push(data as (typeof drafts)[number]);
        } else data = [...drafts];
      }
      return { ok: true, status: 200, json: async () => data };
    }),
  );
  const props = {
    isOpen: true,
    laboratory,
    onClose: vi.fn(),
    onAddExperiment: vi.fn(),
  };
  const view = render(<CreateExperimentModal {...props} />);
  await screen.findByRole('option', { name: 'LinearRegression' });
  const select = (model: string) =>
    fireEvent.change(screen.getByLabelText('Modello'), {
      target: { value: model },
    });
  return { ...view, select, drafts, props };
}

it('inserts ordered steps with empty features, preserves model changes and reloads drafts', async () => {
  const view = await editor();
  view.select('LinearRegression');
  expect(
    screen.queryByRole('option', { name: 'LogisticRegression' }),
  ).toBeNull();
  expect(screen.queryByLabelText(/Early stopping \(/)).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Inserisci passaggi suggeriti' }),
  );
  expect(screen.getByRole('group', { name: '1. SimpleImputer' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '2. StandardScaler' })).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Inserisci passaggi suggeriti' }),
  ).toBeNull();
  view.select('KNN');
  fireEvent.click(screen.getByRole('button', { name: 'Salva bozza' }));
  await screen.findByText('Bozza salvata.');
  const config = view.drafts[0].configuration;
  expect(config.features).toEqual([]);
  expect(
    config.steps.map((step) => ({
      transformer: step.transformer,
      parameters: step.parameters,
    })),
  ).toEqual([imputer, scaler]);
  expect(new Set(config.steps.map((step) => step.id)).size).toBe(2);
  expect(Object.keys(config)).toEqual(Object.keys(emptyConfiguration()));
  view.rerender(<CreateExperimentModal {...view.props} isOpen={false} />);
  view.rerender(<CreateExperimentModal {...view.props} />);
  await waitFor(() =>
    expect(screen.getByLabelText('Modello')).toHaveProperty('value', 'XGBoost'),
  );
  fireEvent.change(screen.getByLabelText('Bozze salvate'), {
    target: { value: 'draft' },
  });
  expect(screen.getByLabelText('Modello')).toHaveProperty('value', 'KNN');
  fireEvent.click(
    within(screen.getByRole('group', { name: '1. SimpleImputer' })).getByRole(
      'button',
      { name: 'Rimuovi passaggio' },
    ),
  );
  expect(screen.getByRole('group', { name: '1. StandardScaler' })).toBeTruthy();
});

it('remembers refusal per model for the session and shows only a note for existing steps', async () => {
  const view = await editor();
  view.select('LinearRegression');
  fireEvent.click(
    screen.getByRole('button', { name: 'Configuro manualmente' }),
  );
  view.select('KNN');
  expect(
    screen.getByRole('button', { name: 'Inserisci passaggi suggeriti' }),
  ).toBeTruthy();
  view.select('LinearRegression');
  expect(
    screen.queryByRole('button', { name: 'Inserisci passaggi suggeriti' }),
  ).toBeNull();
  fireEvent.change(screen.getByLabelText('Aggiungi trasformatore'), {
    target: { value: 'StandardScaler' },
  });
  view.select('KNN');
  expect(screen.getByText(/La pipeline contiene già passaggi/)).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Inserisci passaggi suggeriti' }),
  ).toBeNull();
  expect(screen.getByRole('group', { name: '1. StandardScaler' })).toBeTruthy();
});

it('disables early stopping when switching to an unsupported model', async () => {
  const view = await editor();
  fireEvent.click(screen.getByLabelText(/Early stopping \(/));
  view.select('HistGradientBoosting');
  expect(screen.getByLabelText(/Early stopping \(/)).toHaveProperty(
    'checked',
    true,
  );
  view.select('KNN');
  view.select('XGBoost');
  expect(screen.getByLabelText(/Early stopping \(/)).toHaveProperty(
    'checked',
    false,
  );
});

it('renders locked parameters and preserves structured JSON values', () => {
  const change = vi.fn();
  const parameter = {
    type: 'JSON',
    required: false,
    default: null,
    description: '',
  };
  render(
    <ModelParameters
      config={{ ...emptyConfiguration(), modelAlgorithm: 'MLP' }}
      change={change}
      catalog={{
        ...catalog,
        models: {
          MLP: [
            { ...parameter, name: 'hidden_layer_sizes' },
            {
              ...parameter,
              name: 'early_stopping',
              advanced: true,
              editable: false,
              reason: 'Controlled by the application',
            },
          ],
        },
      }}
    />,
  );
  fireEvent.change(screen.getByLabelText('hidden_layer_sizes'), {
    target: { value: '[8,4]' },
  });
  expect(change).toHaveBeenLastCalledWith({
    hyperparameters: { hidden_layer_sizes: [8, 4] },
  });
  expect(screen.getByLabelText('early_stopping')).toHaveProperty(
    'disabled',
    true,
  );
});
