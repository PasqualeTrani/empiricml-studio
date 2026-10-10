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

const catalog: Catalog = {
  models: {
    XGBoost: [],
    LinearRegression: [],
    KNN: [],
    HistGradientBoosting: [],
  },
  modelMetadata: {
    XGBoost: { earlyStopping: true },
    LinearRegression: {
      earlyStopping: false,
    },
    KNN: { earlyStopping: false },
    HistGradientBoosting: { earlyStopping: true },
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

async function editor(
  drafts: { id: string; configuration: Configuration }[] = [],
) {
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
            id: `draft-${drafts.length + 1}`,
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
    fireEvent.change(screen.getByRole('combobox', { name: 'Modello' }), {
      target: { value: model },
    });
  return { ...view, select, drafts, props };
}

function addTransformer(name: string) {
  fireEvent.change(screen.getByLabelText('Aggiungi trasformatore'), {
    target: { value: name },
  });
}

async function saveDraft() {
  fireEvent.click(screen.getByRole('button', { name: 'Salva bozza' }));
  await screen.findByText('Bozza salvata.');
}

it('keeps pipeline controls in execution order and preview status in the same group', async () => {
  await editor();
  expect(screen.getAllByRole('group', { name: 'Pipeline' })).toHaveLength(1);
  const card = screen.getByRole('group', { name: 'Pipeline' });
  const transformers = within(card).getByLabelText('Aggiungi trasformatore');
  const model = within(card).getByRole('combobox', {
    name: 'Modello',
  });
  const status = within(card).getByRole('status');
  const features = within(card).getByRole('group', {
    name: 'Feature del modello',
  });
  const parameters = within(card).getByRole('group', {
    name: 'Parametri del modello',
  });
  const earlyStopping = within(card).getByLabelText(/Early stopping \(/);
  const ordered = [
    transformers,
    model,
    features,
    parameters,
    earlyStopping,
    status,
  ];
  ordered.slice(1).forEach((element, index) => {
    expect(
      ordered[index].compareDocumentPosition(element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
  for (const label of ['Bozze salvate', 'Nome esperimento', 'Descrizione']) {
    expect(card.contains(screen.getByLabelText(label))).toBe(false);
  }
  expect(
    card.contains(screen.getByRole('button', { name: 'Salva bozza' })),
  ).toBe(false);
});

it('changes models without proposals or automatic steps in an empty pipeline', async () => {
  const view = await editor();
  for (const model of Object.keys(catalog.models)) {
    view.select(model);
    expect(screen.queryByLabelText('Preparazione suggerita')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Inserisci passaggi suggeriti' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Configuro manualmente' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Rimuovi passaggio' }),
    ).toBeNull();
  }
  await saveDraft();
  expect(view.drafts[0].configuration.steps).toEqual([]);
});

it('adds manual steps, preserves them across model changes, reorders, reloads and removes them', async () => {
  const view = await editor();
  addTransformer('SimpleImputer');
  addTransformer('StandardScaler');
  const step = screen.getByRole('group', { name: '1. SimpleImputer' });
  fireEvent.click(
    within(step).getByRole('button', { name: /Seleziona feature/ }),
  );
  fireEvent.click(within(step).getByRole('checkbox', { name: 'x' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  await saveDraft();
  const original = view.drafts[0].configuration;
  expect(original.steps.map((item) => item.parameters.features)).toEqual([
    ['x'],
    [],
  ]);
  expect(new Set(original.steps.map((item) => item.id)).size).toBe(2);
  view.select('LinearRegression');
  view.select('KNN');
  expect(screen.queryByLabelText('Preparazione suggerita')).toBeNull();
  fireEvent.click(within(step).getByRole('button', { name: 'Sposta giù' }));
  await saveDraft();
  await waitFor(() => expect(view.drafts).toHaveLength(2));
  expect(view.drafts[1].configuration.steps).toEqual(
    [...original.steps].reverse(),
  );
  view.rerender(<CreateExperimentModal {...view.props} isOpen={false} />);
  view.rerender(<CreateExperimentModal {...view.props} />);
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Modello' })).toHaveProperty(
      'value',
      'XGBoost',
    ),
  );
  fireEvent.change(screen.getByLabelText('Bozze salvate'), {
    target: { value: 'draft-2' },
  });
  expect(screen.getByRole('combobox', { name: 'Modello' })).toHaveProperty(
    'value',
    'KNN',
  );
  await saveDraft();
  await waitFor(() => expect(view.drafts).toHaveLength(3));
  expect(view.drafts[2].configuration).toEqual(view.drafts[1].configuration);
  fireEvent.click(
    within(screen.getByRole('group', { name: '1. StandardScaler' })).getByRole(
      'button',
      { name: 'Rimuovi passaggio' },
    ),
  );
  expect(screen.getByRole('group', { name: '1. SimpleImputer' })).toBeTruthy();
  expect(screen.queryByRole('group', { name: /StandardScaler/ })).toBeNull();
});

it('preserves legacy accepted preparation steps, IDs, parameters and features when loading drafts', async () => {
  const configuration: Configuration = {
    ...emptyConfiguration(),
    name: 'Legacy draft',
    modelAlgorithm: 'LinearRegression',
    features: ['x'],
    steps: [
      {
        id: 'legacy-imputer',
        transformer: 'SimpleImputer',
        parameters: { features: ['x'], strategy: 'mean' },
      },
      {
        id: 'legacy-scaler',
        transformer: 'StandardScaler',
        parameters: { features: ['x'], suffix: '' },
      },
    ],
  };
  const view = await editor([{ id: 'legacy', configuration }]);
  fireEvent.change(screen.getByLabelText('Bozze salvate'), {
    target: { value: 'legacy' },
  });
  expect(screen.getByRole('group', { name: '1. SimpleImputer' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '2. StandardScaler' })).toBeTruthy();
  await saveDraft();
  expect(view.drafts[1].configuration).toEqual(configuration);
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

it('preserves incomplete parameter text while closing and reopening advanced details', () => {
  render(
    <ModelParameters
      config={{ ...emptyConfiguration(), modelAlgorithm: 'XGBoost' }}
      change={vi.fn()}
      catalog={{
        ...catalog,
        models: {
          XGBoost: [
            {
              name: 'constraints',
              type: 'JSON',
              required: false,
              advanced: true,
              default: null,
              description: '',
            },
          ],
        },
      }}
    />,
  );
  const input = screen.getByLabelText('constraints');
  const details = input.closest('details')!;
  details.open = true;
  fireEvent.change(input, { target: { value: '[1,' } });
  details.open = false;
  expect(input).toHaveProperty('value', '[1,');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  details.open = true;
  expect(screen.getByLabelText('constraints')).toBe(input);
});
