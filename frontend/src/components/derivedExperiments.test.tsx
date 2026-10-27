import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useExperimentPages } from '../hooks/useExperimentPages';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { Experiment, Laboratory, Project } from '../types/empiric';
import { ExperimentEditorPage } from './ExperimentEditorPage';
import { LaboratoryDetailView } from './LaboratoryDetailView';
import { NativeResultsTable } from './NativeResultsTable';
import {
  laboratory as base,
  catalog,
  choose,
  confirm,
  editModel,
  initializePreview,
} from './canvasTestUtils';

const configuration = {
  ...emptyConfiguration(),
  name: 'Alpha',
  description: 'Saved description',
  modelAlgorithm: 'XGBoost',
  hyperparameters: { n_estimators: 4 },
  features: ['x'],
  targetTransform: 'Log1pTarget',
};
const experiments = ['Alpha', 'Beta', 'Pending'].map((name, index) => ({
  id: name,
  description: configuration.description,
  error: null,
  result: null,
  createdAt: '2026-10-16T00:00:00Z',
  labId: base.id,
  name,
  modelAlgorithm: 'XGBoost',
  nativeExperimentId: index + 1,
  status: index === 2 ? 'queued' : 'completed',
  configuration: { ...configuration, name },
})) as Experiment[];
const laboratory: Laboratory = {
  ...base,
  name: 'Laboratory',
  experiments,
  results: {
    columns: [{ name: 'name', type: 'String' }],
    rows: experiments.map((e) => ({
      experiment_id: e.nativeExperimentId,
      name: e.name,
    })),
  },
};
const props = {
  project: { name: 'Research' } as Project,
  laboratory,
  onBack: vi.fn(),
  onOpenNewExperiment: vi.fn(),
  onInspectExperiment: vi.fn(),
};
const select = (name: string) =>
  screen.getByRole('checkbox', { name: `Seleziona esperimento ${name}` });
const copyButton = () =>
  screen.queryByRole('button', { name: 'Usa come Bozza' });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('selects only one completed experiment and isolates checkbox activation from row details', () => {
  render(<LaboratoryDetailView {...props} />);
  expect(copyButton()).toHaveProperty('disabled', true);
  expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  fireEvent.click(select('Alpha'));
  expect(select('Alpha')).toHaveProperty('checked', true);
  expect(screen.getByText('Origine: Alpha')).toBeTruthy();
  fireEvent.keyDown(select('Alpha'), { key: ' ' });
  fireEvent.keyDown(select('Alpha'), { key: 'Enter' });
  expect(props.onInspectExperiment).not.toHaveBeenCalled();
  fireEvent.click(select('Beta'));
  expect(select('Alpha')).toHaveProperty('checked', false);
  expect(select('Beta')).toHaveProperty('checked', true);
  fireEvent.click(select('Beta'));
  expect(copyButton()).toHaveProperty('disabled', true);
  const row = screen.getByRole('row', { name: 'Dettagli esperimento Alpha' });
  fireEvent.click(within(row).getByText('Alpha'));
  fireEvent.keyDown(row, { key: ' ' });
  fireEvent.keyDown(row, { key: 'Enter' });
  expect(props.onInspectExperiment).toHaveBeenCalledTimes(3);
});

it('retains selection across sorting, filtering, compact mode and polling, but clears removed sources and changed laboratories', () => {
  const view = render(<LaboratoryDetailView {...props} />);
  fireEvent.click(select('Alpha'));
  fireEvent.click(screen.getByRole('button', { name: 'Nome esperimento' }));
  fireEvent.click(screen.getByRole('switch', { name: 'Vista Compatta' }));
  expect(select('Alpha')).toHaveProperty('checked', true);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Beta' },
  });
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={structuredClone(laboratory)}
    />,
  );
  expect(screen.queryByRole('checkbox', { name: /Alpha/ })).toBeNull();
  expect(copyButton()).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  expect(select('Alpha')).toHaveProperty('checked', true);
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{ ...laboratory, experiments: experiments.slice(1) }}
    />,
  );
  expect(copyButton()).toHaveProperty('disabled', true);
  view.rerender(<LaboratoryDetailView {...props} />);
  expect(select('Alpha')).toHaveProperty('checked', false);
  fireEvent.click(select('Alpha'));
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{ ...laboratory, id: 'other' }}
    />,
  );
  expect(copyButton()).toHaveProperty('disabled', true);
  view.rerender(<LaboratoryDetailView {...props} />);
  expect(select('Alpha')).toHaveProperty('checked', false);
});

it('does not add selection controls to fold results', () => {
  render(<NativeResultsTable table={laboratory.results} metrics={[]} />);
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByText('Seleziona esperimento')).toBeNull();
});

function PageFixture(properties: Parameters<typeof LaboratoryDetailView>[0]) {
  const navigation = useExperimentPages();
  return (
    <>
      <div hidden={!!navigation.page}>
        <LaboratoryDetailView
          {...properties}
          onOpenNewExperiment={(config) => {
            properties.onOpenNewExperiment(config);
            navigation.openEditor(config);
          }}
        />
      </div>
      {navigation.page?.kind === 'editor' && (
        <ExperimentEditorPage
          laboratory={properties.laboratory}
          initialConfiguration={navigation.page.configuration}
          onClose={navigation.close}
          onAddExperiment={() => {}}
        />
      )}
    </>
  );
}

it('prefills once, preserves edits across resource loading and polling, cancels without submission and retains edits after launch failure', async () => {
  let resolveCatalog!: (value: unknown) => void;
  const pendingCatalog = new Promise((resolve) => {
    resolveCatalog = resolve;
  });
  const requests: { path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      requests.push({
        path,
        body: options.body && JSON.parse(String(options.body)),
      });
      if (path.endsWith('/experiment-batches'))
        throw new Error('Launch failed');
      let data: unknown = [];
      if (path.includes('/catalogs')) data = await pendingCatalog;
      const columns = [{ name: 'x', type: 'Float64' }];
      if (path.includes('/datasets/')) data = { columns };
      if (path.endsWith('/previews')) data = { id: 'preview' };
      if (path.includes('/jobs/'))
        data = {
          status: 'completed',
          result: {
            columns,
            steps: [],
            invalidFeatures: [],
            blockedStep: null,
          },
        };
      return { ok: true, status: 200, json: async () => data };
    }),
  );
  let view!: ReturnType<typeof render>;
  await initializePreview(() => {
    view = render(<PageFixture {...props} />);
    fireEvent.click(select('Alpha'));
    fireEvent.click(copyButton()!);
    expect(
      screen.getByRole('textbox', { name: 'Nome esperimento' }),
    ).toHaveProperty('value', 'Alpha · Copia');
    expect(screen.getByRole('textbox', { name: 'Descrizione' })).toHaveProperty(
      'value',
      configuration.description,
    );
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Nome esperimento' }),
      {
        target: { value: 'Edited copy' },
      },
    );
    resolveCatalog(catalog);
  });
  view.rerender(
    <PageFixture {...props} laboratory={structuredClone(laboratory)} />,
  );
  expect(
    screen.getByRole('textbox', { name: 'Nome esperimento' }),
  ).toHaveProperty('value', 'Edited copy');
  editModel();
  expect(screen.getByLabelText('n_estimators', { exact: true })).toHaveProperty(
    'value',
    '4',
  );
  choose('n_estimators', '8');
  confirm();
  expect(
    requests.filter((r) => r.path.endsWith('/experiment-batches')),
  ).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Torna al laboratorio' }));
  expect(copyButton()).toBeTruthy();
  await initializePreview(() => {
    fireEvent.click(copyButton()!);
  });
  expect(
    screen.getByRole('textbox', { name: 'Nome esperimento' }),
  ).toHaveProperty('value', 'Alpha · Copia');
  editModel();
  expect(screen.getByLabelText('n_estimators', { exact: true })).toHaveProperty(
    'value',
    '4',
  );
  choose('n_estimators', '7');
  confirm();
  fireEvent.click(screen.getByRole('button', { name: 'Lancia Esperimento' }));
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toContain('Launch failed'),
  );
  expect(
    requests.find((r) => r.path.endsWith('/experiment-batches'))?.body,
  ).toMatchObject({
    common: {
      name: 'Alpha · Copia',
      description: configuration.description,
      features: ['x'],
    },
    algorithms: [
      { modelAlgorithm: 'XGBoost', hyperparameters: { n_estimators: 7 } },
    ],
    targetTransforms: ['Log1pTarget'],
  });
  expect(experiments[0].configuration).toEqual(configuration);
  editModel();
  expect(screen.getByLabelText('n_estimators', { exact: true })).toHaveProperty(
    'value',
    '7',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  fireEvent.click(screen.getByRole('button', { name: 'Torna al laboratorio' }));
  fireEvent.click(screen.getByRole('button', { name: 'Nuovo Esperimento' }));
  expect(props.onOpenNewExperiment).toHaveBeenCalledTimes(3);
  expect(props.onOpenNewExperiment).toHaveBeenLastCalledWith(undefined);
}, 15000);
