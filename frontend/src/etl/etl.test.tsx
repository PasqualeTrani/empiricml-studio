import { ResourceWindow } from '../components/ResourceWindow';
import { ReactFlowProvider } from '@xyflow/react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EtlCatalog, ETL_DRAG_MIME } from './EtlCatalog';
import { EtlDiagram } from './EtlDiagram';
import { EtlResults } from './EtlResults';
import { ConnectorForm } from './ConnectorForm';
import { DatasetForm } from './DatasetForm';
import { NodePanel } from './NodePanel';
import { OperationFields } from './OperationFields';
import { datasetChoices } from './datasetChoices';
import { formatEtlError } from './etlGraphHelpers';
import { nodeDetails } from './nodeSummary';
import { useEtlEditor } from './useEtlEditor';
import type { Etl, EtlDefinition, EtlOperation, ProjectDataset } from './types';
import type { Dataset } from '../types/empiric';

const initial: Etl = {
  id: 'etl',
  projectId: 'project',
  name: 'Sales ETL',
  description: '',
  filename: 'sales-etl-data.parquet',
  latestDatasetId: null,
  definition: { version: 2, nodes: [], edges: [], output: null },
};
const response = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('offers only project-owned latest nonempty ETL results and excludes global uploads', () => {
  const uploaded = { id: 'upload', name: 'uploaded' } as Dataset;
  const generated = {
    id: 'new',
    projectId: 'project',
    latestVersion: true,
    rows: 4,
    provenance: { etlId: 'etl', runId: 'new' },
  } as Dataset;
  expect(
    datasetChoices(
      [
        uploaded,
        generated,
        { ...generated, id: 'old', latestVersion: false },
        { ...generated, id: 'foreign', projectId: 'other' },
        { ...generated, id: 'empty', rows: 0 },
      ],
      'project',
    ).map((item) => item.id),
  ).toEqual(['new']);
});

it('configures ETL nodes in a modal dialog without disconnect or remove commands and keeps edits local until confirmed', () => {
  const joinCatalog: EtlOperation[] = [
    {
      operation: 'join',
      label: 'Join',
      category: 'join',
      fields: [
        {
          name: 'how',
          label: 'Tipo',
          type: 'select',
          default: 'inner',
          options: [
            'inner',
            'left',
            'right',
            'full',
            'semi',
            'anti',
            'cross',
            'asof',
          ],
        },
        {
          name: 'leftOn',
          label: 'Chiavi sinistre',
          type: 'columns',
          default: [],
          options: null,
        },
        {
          name: 'rightOn',
          label: 'Chiavi destre',
          type: 'columns',
          default: [],
          options: null,
        },
        {
          name: 'coalesce',
          label: 'Unisci chiavi omonime',
          type: 'boolean',
          default: false,
          options: null,
        },
      ],
    },
  ];
  const node = {
    id: 'uuid-join-9999',
    operation: 'join',
    label: 'Joined sales',
    parameters: {
      how: 'inner',
      leftOn: ['id'],
      rightOn: ['id'],
      coalesce: false,
    },
    position: { x: 260, y: 60 },
  };
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(
    <NodePanel
      node={node}
      catalog={joinCatalog}
      datasets={[]}
      onClose={onClose}
      onConfirm={onConfirm}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: 'Join' });
  expect(dialog.textContent).not.toContain('uuid-join-9999');
  expect(screen.queryByRole('button', { name: 'Scollega' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Rimuovi nodo' })).toBeNull();
  expect(screen.queryByLabelText('Suffisso omonime')).toBeNull();
  expect(screen.queryByLabelText('Cardinalità attesa')).toBeNull();
  expect(screen.queryByLabelText('Direzione as-of')).toBeNull();
  expect(
    screen.queryByLabelText('Tolleranza as-of (numero o durata)'),
  ).toBeNull();
  expect(screen.queryByLabelText('Gruppi as-of')).toBeNull();
  expect(
    screen.queryByLabelText(
      'Ordina per (obbligatorio per operazioni ordinate)',
    ),
  ).toBeNull();
  fireEvent.change(screen.getByLabelText('Etichetta nodo'), {
    target: { value: 'Updated join' },
  });
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Conferma' }));
  expect(onConfirm).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'uuid-join-9999', label: 'Updated join' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  expect(onClose).toHaveBeenCalledOnce();
});

it('renders only node names inside cards, hides React Flow attribution, shows hover details, and deletes via context menu or Delete key', () => {
  const definition: EtlDefinition = {
    version: 2,
    output: 'n2',
    nodes: [
      {
        id: 'n1',
        operation: 'extract',
        label: 'Orders Feed',
        parameters: { datasetId: 'c1' },
        position: { x: 0, y: 0 },
      },
      {
        id: 'n2',
        operation: 'filter',
        label: 'Active Orders',
        parameters: {
          predicate: { op: 'gt', args: [{ column: 'x' }, { literal: 10 }] },
        },
        position: { x: 260, y: 0 },
      },
    ],
    edges: [{ id: 'e1', source: 'n1', target: 'n2', port: 'input' }],
  };
  const catalog: EtlOperation[] = [
    { operation: 'extract', label: 'Extract', category: 'source', fields: [] },
    {
      operation: 'filter',
      label: 'Filtra righe',
      category: 'filter',
      fields: [
        {
          name: 'predicate',
          label: 'Condizione',
          type: 'expression',
          default: null,
          options: null,
        },
      ],
    },
  ];
  const datasets = [
    {
      id: 'c1',
      projectId: 'p1',
      name: 'Warehouse CSV',
      description: '',
      origin: 'datascript',
      source: {},
      currentVersionId: null,
      currentVersion: null,
      operation: null,
      updatedAt: '2026-11-15T00:00:00Z',
    },
  ] satisfies ProjectDataset[];
  expect(nodeDetails(definition.nodes[0], catalog[0], datasets)).toEqual([
    { label: 'Dataset', value: 'Warehouse CSV' },
  ]);
  const onChange = vi.fn();
  const onSelect = vi.fn();
  const onEditNode = vi.fn();
  const onRemoveNode = vi.fn();
  const { container } = render(
    <ReactFlowProvider>
      <EtlDiagram
        definition={definition}
        catalog={catalog}
        datasets={datasets}
        selected="n2"
        previewNodeId="n2"
        onSelect={onSelect}
        onChange={onChange}
        onEditNode={onEditNode}
        onRemoveNode={onRemoveNode}
      />
    </ReactFlowProvider>,
  );
  expect(container.querySelector('.react-flow__attribution')).toBeNull();
  const cards = container.querySelectorAll('.etl-diagram-node');
  expect(cards).toHaveLength(2);
  expect(cards[0].querySelector('img')?.getAttribute('src')).toContain(
    'extract.svg',
  );
  expect(cards[1].querySelector('img')?.getAttribute('width')).toBe('64');
  expect(cards[0].textContent).toBe('Orders Feed');
  expect(cards[1].textContent).toBe('Active Orders');
  expect(screen.queryByRole('tooltip')).toBeNull();

  fireEvent.mouseEnter(cards[1]);
  const tooltip = screen.getByRole('tooltip', {
    name: 'Dettagli Active Orders',
  });
  expect(tooltip.textContent).toContain('Filtra righe');
  expect(tooltip.textContent).toContain('Output finale');
  expect(tooltip.textContent).toContain('In anteprima');
  expect(tooltip.textContent).toContain('x > 10');
  fireEvent.mouseLeave(cards[1]);
  expect(screen.queryByRole('tooltip')).toBeNull();

  fireEvent.focus(cards[1]);
  fireEvent.mouseEnter(cards[0]);
  expect(
    screen.getByRole('tooltip', { name: 'Dettagli Active Orders' }),
  ).toBeTruthy();
  fireEvent.blur(cards[1]);
  expect(
    screen.getByRole('tooltip', { name: 'Dettagli Orders Feed' }),
  ).toBeTruthy();
  fireEvent.mouseLeave(cards[0]);

  fireEvent.doubleClick(cards[1]);
  expect(onEditNode).toHaveBeenCalledWith('n2');

  fireEvent.contextMenu(cards[0], { clientX: 40, clientY: 40 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Elimina nodo' }));
  expect(onRemoveNode).toHaveBeenCalledWith('n1');
  fireEvent.keyDown(cards[1], { key: 'Delete' });
  expect(onRemoveNode).toHaveBeenCalledWith('n2');
  expect(onChange).not.toHaveBeenCalled();
});

it('renders human-readable node names instead of UUIDs in preview results and formatted errors', () => {
  const nodes = [
    {
      id: 'raw-uuid-abc123',
      operation: 'extract',
      label: 'Sales Feed',
      parameters: {},
      position: { x: 0, y: 0 },
    },
    {
      id: 'raw-uuid-def456',
      operation: 'filter',
      label: 'Active Orders',
      parameters: {},
      position: { x: 260, y: 0 },
    },
  ];
  expect(
    formatEtlError(
      'Node raw-uuid-def456 (filter): columns: select at least one column',
      nodes,
    ),
  ).toBe('Nodo "Active Orders" (filter): columns: select at least one column');
  const { container } = render(
    <EtlResults
      preview={{
        columns: [{ name: 'id', type: 'Int64' }],
        rows: [{ id: 1 }],
        disconnected: ['raw-uuid-def456'],
      }}
      stale={false}
      nodes={nodes}
      previewNodeId="raw-uuid-abc123"
    />,
  );
  expect(container.textContent).not.toContain('raw-uuid-abc123');
  expect(container.textContent).not.toContain('raw-uuid-def456');
  expect(container.textContent).toContain(
    'Nodi esclusi dall’anteprima: Active Orders',
  );
  expect(container.textContent).toContain('(Sales Feed)');
  expect(container.textContent).not.toContain('connector missing');
  expect(screen.queryByText(/Cronologia esecuzioni/)).toBeNull();
});

it('shows every operation in the toolbar and supports drag-and-drop and click addition', () => {
  const catalog: EtlOperation[] = [
    { operation: 'extract', label: 'Extract', category: 'source', fields: [] },
    { operation: 'join', label: 'Join', category: 'join', fields: [] },
    {
      operation: 'filter',
      label: 'Filtra righe',
      category: 'filter',
      fields: [],
    },
  ];
  const onAdd = vi.fn();
  render(<EtlCatalog catalog={catalog} onAdd={onAdd} />);
  expect(screen.getAllByRole('button')).toHaveLength(3);
  expect(screen.queryByRole('searchbox')).toBeNull();
  const joinBtn = screen.getByRole('button', { name: 'Aggiungi Join' });
  const setData = vi.fn();
  fireEvent.dragStart(joinBtn.closest('[draggable="true"]')!, {
    dataTransfer: { setData, effectAllowed: '' },
  });
  expect(setData).toHaveBeenCalledWith(ETL_DRAG_MIME, 'join');
  fireEvent.click(joinBtn);
  expect(onAdd).toHaveBeenCalledWith('join');
});

it('keeps a captured run definition and saves the current draft', async () => {
  const fetch = vi.fn(async (_path: string, options?: RequestInit) =>
    response(options?.method === 'POST' ? { id: 'job', status: 'queued' } : []),
  );
  vi.stubGlobal('fetch', fetch);
  const { result } = renderHook(() => useEtlEditor(initial));
  act(() => result.current.setEtl({ ...initial, name: 'Changed name' }));
  expect(result.current.dirty).toBe(true);
  await act(() => result.current.submit('run', ''));
  const submission = fetch.mock.calls.find(
    ([, options]) => options?.method === 'POST',
  );
  expect(JSON.parse(String(submission?.[1]?.body)).etl.name).toBe(
    'Changed name',
  );
  expect(result.current.dirty).toBe(false);
});

it.each(['graph', 'version'])(
  'does not apply an older preview after changing the %s',
  async (change) => {
    let finish: (value: unknown) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, options?: RequestInit) => {
        if (options?.method === 'POST')
          return response({ id: 'preview', status: 'queued' });
        if (path.includes('/jobs/'))
          return new Promise((resolve) => {
            finish = resolve;
          });
        return response([]);
      }),
    );
    const { result, rerender } = renderHook(
      ({ versions }) => useEtlEditor(initial, versions),
      { initialProps: { versions: 'v1' } },
    );
    await act(() => result.current.submit('preview', 'source'));
    await waitFor(
      () =>
        expect(
          vi
            .mocked(fetch)
            .mock.calls.some(([path]) => String(path).includes('/jobs/')),
        ).toBe(true),
      { timeout: 2000 },
    );
    if (change === 'graph')
      act(() =>
        result.current.setEtl({
          ...initial,
          definition: {
            ...initial.definition,
            nodes: [
              {
                id: 'new',
                operation: 'extract',
                label: '',
                parameters: {},
                position: { x: 0, y: 0 },
              },
            ],
          },
        }),
      );
    else rerender({ versions: 'v2' });
    await act(async () =>
      finish(
        response({
          id: 'preview',
          status: 'completed',
          result: { rows: [{ x: 1 }], columns: [], disconnected: [] },
        }),
      ),
    );
    expect(result.current.preview).toBeNull();
  },
);

it('guards page navigation when there are unsaved changes', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response([])),
  );
  vi.stubGlobal(
    'confirm',
    vi.fn(() => false),
  );
  const { result } = renderHook(() => useEtlEditor(initial));
  act(() => result.current.setEtl({ ...initial, description: 'Unsaved' }));
  expect(
    window.dispatchEvent(
      new Event('studio-before-navigate', { cancelable: true }),
    ),
  ).toBe(false);
  expect(window.confirm).toHaveBeenCalledOnce();
});

it('shows an explicitly saved null literal without replacing it with the default', () => {
  render(
    <OperationFields
      fields={[
        {
          name: 'value',
          label: 'Valore',
          type: 'literal',
          default: 0,
          options: null,
        },
      ]}
      values={{ value: null }}
      onChange={vi.fn()}
    />,
  );
  expect(
    (screen.getByLabelText('Tipo valore') as HTMLSelectElement).value,
  ).toBe('null');
});

it('shows real S3 fields and Verifica connessione in ConnectorForm, and renders Dataset page with tree and stable preview', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      response(
        String(path).endsWith('/tests')
          ? {
              id: 'job-test',
              status: 'completed',
              error: null,
              createdAt: '2026-10-25T10:00:00Z',
              result: { message: 'Connessione S3 verificata' },
            }
          : { id: 'etl-1', name: 'Pipeline ETL' },
      ),
    ),
  );
  const onTested = vi.fn();
  const s3Connector = {
    id: 'conn-s3',
    projectId: 'project',
    name: 'S3 Bucket',
    description: 'Data lake',
    kind: 's3',
    configuration: {
      region: 'eu-west-1',
      bucket: 'empiric-bucket',
      prefix: 'raw/',
    },
    configuredSecrets: ['accessKeyId', 'secretAccessKey'],
  };
  const view = render(
    <ConnectorForm
      projectId="project"
      catalog={[
        {
          kind: 's3',
          label: 'Amazon S3',
          family: 'file',
          fields: ['region', 'bucket', 'prefix'],
          secrets: ['accessKeyId', 'secretAccessKey'],
        },
      ]}
      initial={s3Connector}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      onTested={onTested}
    />,
  );
  expect((screen.getByLabelText('Bucket') as HTMLInputElement).value).toBe(
    'empiric-bucket',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Verifica connessione' }));
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain(
      'Connessione S3 verificata',
    ),
  );
  view.unmount();

  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      response(
        path.endsWith('/tree')
          ? []
          : path.endsWith('/preview')
            ? {
                logicalPath: 'v1/data.parquet',
                columns: [{ name: 'amount', type: 'Float64' }],
                rows: Array.from({ length: 5 }, (_, i) => ({
                  amount: 42.5 + i,
                })),
              }
            : path.includes('/etls/')
              ? { id: 'etl-1', name: 'Pipeline ETL' }
              : {
                  id: 'ds-1',
                  name: 'Sales Dataset',
                  source: { etlId: 'etl-1' },
                  origin: 'etl',
                },
      ),
    ),
  );
  const onOpenEtl = vi.fn();
  render(
    <DatasetForm
      initial={{
        id: 'ds-1',
        projectId: 'project',
        name: 'Sales Dataset',
        description: 'Output ETL',
        origin: 'etl',
        source: { etlId: 'etl-1' },
        currentVersionId: 'v1',
        currentVersion: {
          id: 'v1',
          projectDatasetId: 'ds-1',
          projectId: 'project',
          name: 'Sales Dataset',
          rows: 10,
          columns: [{ name: 'amount', type: 'Float64' }],
          preview: Array.from({ length: 20 }, (_, index) => ({
            amount: 42.5 + index,
          })),
          createdAt: '2026-10-25T10:00:00Z',
          path: '/tmp/v1.parquet',
        },
        operation: null,
        updatedAt: '2026-10-25T10:00:00Z',
      }}
      onClose={vi.fn()}
      onOpenEtl={onOpenEtl}
    />,
  );
  expect(screen.getAllByRole('tab')).toHaveLength(2);
  fireEvent.click(screen.getByRole('tab', { name: 'Anteprima' }));
  await screen.findByText('42.5');
  expect(screen.getByText('42.5')).toBeTruthy();
  expect(screen.queryByText('47.5')).toBeNull();
  expect(
    document.querySelectorAll('.dataset-preview-scroll tbody tr'),
  ).toHaveLength(5);
  expect(screen.queryByLabelText('Storico versioni')).toBeNull();
  expect(screen.queryByText('Scarica Parquet')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Schema' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Apri ETL' }));
  await waitFor(() =>
    expect(onOpenEtl).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'etl-1' }),
    ),
  );
});

it('opens and saves a legacy definition without normalizing output or positions', async () => {
  const legacy: Etl = {
    ...initial,
    definition: {
      version: 2,
      nodes: ['source', 'other'].map((id) => ({
        id,
        label: id,
        operation: 'extract',
        parameters: {},
        position: { x: 81, y: -25 },
      })),
      edges: [],
      output: 'source',
    },
  };
  const fetch = vi.fn(async () => response([]));
  vi.stubGlobal('fetch', fetch);
  const { result } = renderHook(() => useEtlEditor(legacy));
  expect(result.current.etl.definition).toEqual(legacy.definition);
  expect(result.current.dirty).toBe(false);
  await act(() => result.current.submit('save', 'source'));
  const request = fetch.mock.calls as unknown as [string, RequestInit][];
  const saved = request.find(([, options]) => options?.method === 'PUT');
  expect(JSON.parse(String(saved?.[1].body)).definition).toEqual(
    legacy.definition,
  );
});

it('shows only the custom function name and kind on hover and keyboard focus', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const definition: EtlDefinition = {
    version: 2,
    nodes: [
      {
        id: 'custom',
        operation: 'custom_function',
        label: 'My function',
        position: { x: 0, y: 0 },
        configured: false,
        parameters: {
          code: 'def secret(): pass',
          bindings: [{ edgeId: 'edge', argument: 'frame' }],
        },
      },
    ],
    edges: [],
    output: 'custom',
  };
  const view = render(
    <ReactFlowProvider>
      <EtlDiagram
        definition={definition}
        catalog={[]}
        datasets={[]}
        selected="custom"
        previewNodeId="custom"
        schemas={{ custom: { issue: 'Invalid code' } } as never}
        onSelect={vi.fn()}
        onChange={vi.fn()}
      />
    </ReactFlowProvider>,
  );
  const node = view.container.querySelector('.etl-diagram-node')!;
  fireEvent.mouseEnter(node);
  expect(screen.getByRole('tooltip').textContent).toBe(
    'My functionFunzione custom',
  );
  fireEvent.mouseLeave(node);
  fireEvent.focus(node);
  expect(screen.getByRole('tooltip').textContent).toBe(
    'My functionFunzione custom',
  );
});

it('closes through the window X only after the unsaved changes guard permits it', async () => {
  const { EtlEditor } = await import('./EtlEditor');
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(response([]))),
  );
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const close = vi.fn();
  render(
    <ResourceWindow title="ETL" onClose={close}>
      <EtlEditor initial={initial} />
    </ResourceWindow>,
  );
  expect(screen.queryByRole('button', { name: 'Torna a Project' })).toBeNull();
  expect(screen.queryByText(/Cronologia esecuzioni/)).toBeNull();
  const back = screen.getByRole('button', { name: 'Chiudi finestra' });
  expect(screen.queryByText('Crea il tuo ETL')).toBeNull();
  expect(screen.queryByLabelText('Percorso ETL')).toBeNull();
  fireEvent.change(screen.getByLabelText('Nome ETL'), {
    target: { value: 'Changed ETL' },
  });
  fireEvent.click(back);
  expect(confirm).toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(back);
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
});

it.each([true, false])(
  'notifies the collection only when ETL submission is accepted (%s)',
  async (accepted) => {
    const onAccepted = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options?: RequestInit) => {
        if (options?.method === 'POST') {
          if (!accepted) throw new Error('Rejected');
          return response({ id: 'accepted', status: 'queued' });
        }
        return response([]);
      }),
    );
    const { result } = renderHook(() => useEtlEditor(initial, '', onAccepted));
    await act(async () => {
      await Promise.all([
        result.current.submit('run', ''),
        result.current.submit('run', ''),
      ]);
    });
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([, options]) => options?.method === 'POST'),
    ).toHaveLength(1);
    if (accepted)
      expect(onAccepted).toHaveBeenCalledWith(
        initial,
        expect.objectContaining({ id: 'accepted' }),
      );
    else {
      expect(onAccepted).not.toHaveBeenCalled();
      expect(result.current.error).toContain('Rejected');
    }
  },
);
