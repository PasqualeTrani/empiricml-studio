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
import { EtlResults } from './EtlResults';
import { NodePanel } from './NodePanel';
import { OperationFields } from './OperationFields';
import { datasetChoices } from './datasetChoices';
import {
  PERIMETER_HANDLES,
  connectNodes,
  formatEtlError,
  nextNodeLabel,
  resolveEdgeHandles,
  resolveOutputNode,
  swapJoinInputs,
} from './etlGraphHelpers';
import { outputFilename, useEtlEditor } from './useEtlEditor';
import type { Etl, EtlDefinition, EtlOperation } from './types';
import type { Dataset } from '../types/empiric';

const initial: Etl = {
  id: 'etl',
  projectId: 'project',
  name: 'Sales ETL',
  description: '',
  filename: 'sales-etl-data.parquet',
  latestDatasetId: null,
  definition: { version: 1, nodes: [], edges: [], output: null },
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

it('offers only project-owned latest nonempty ETL results while preserving uploaded datasets', () => {
  const uploaded = { id: 'upload', name: 'uploaded' } as Dataset;
  const generated = {
    id: 'new',
    projectId: 'project',
    latestEtlResult: true,
    rows: 4,
    provenance: { etlId: 'etl', runId: 'new' },
  } as Dataset;
  expect(
    datasetChoices(
      [
        uploaded,
        generated,
        { ...generated, id: 'old', latestEtlResult: false },
        { ...generated, id: 'foreign', projectId: 'other' },
        { ...generated, id: 'empty', rows: 0 },
      ],
      'project',
    ).map((item) => item.id),
  ).toEqual(['upload', 'new']);
});

it('normalizes the preview filename consistently', () => {
  expect(outputFilename('Résumé Sales / 2026')).toBe(
    'resume-sales-2026-data.parquet',
  );
  expect(outputFilename('???')).toBe('etl-data.parquet');
});

it('connects explicit left and right inputs, swaps join ports, and hides raw node IDs', () => {
  const definition: EtlDefinition = {
    version: 1,
    output: 'uuid-join-9999',
    nodes: [
      {
        id: 'uuid-left-1111',
        operation: 'extract',
        label: 'Orders source',
        parameters: {},
        position: { x: 0, y: 0 },
      },
      {
        id: 'uuid-right-2222',
        operation: 'extract',
        label: 'Customers source',
        parameters: {},
        position: { x: 0, y: 120 },
      },
      {
        id: 'uuid-join-9999',
        operation: 'join',
        label: 'Joined sales',
        parameters: {},
        position: { x: 260, y: 60 },
      },
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'uuid-left-1111',
        target: 'uuid-join-9999',
        port: 'left',
      },
    ],
  };
  const change = vi.fn();
  const preview = vi.fn();
  const { container } = render(
    <NodePanel
      node={definition.nodes[2]}
      definition={definition}
      catalog={[]}
      connectors={[]}
      files={[]}
      onChange={change}
      onPreview={preview}
    />,
  );
  expect(container.textContent).not.toContain('uuid-left-1111');
  expect(container.textContent).not.toContain('uuid-right-2222');
  expect(container.textContent).not.toContain('uuid-join-9999');
  expect(container.textContent).toContain('Orders source → Sinistro');
  fireEvent.change(screen.getByLabelText('Nodo sorgente'), {
    target: { value: 'uuid-right-2222' },
  });
  fireEvent.change(screen.getByLabelText('Ingresso'), {
    target: { value: 'right' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Collega' }));
  expect(change.mock.calls[0][0].edges[1]).toMatchObject({
    source: 'uuid-right-2222',
    target: 'uuid-join-9999',
    port: 'right',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Inverti ingressi' }));
  expect(change.mock.calls[1][0].edges[0].port).toBe('right');
  fireEvent.click(
    screen.getByRole('button', { name: 'Simula fino a questo nodo' }),
  );
  expect(preview).toHaveBeenCalledOnce();
});

it('automatically resolves output to the terminal sink node and assigns join ports cleanly', () => {
  const nodes = [
    {
      id: 'n1',
      operation: 'extract',
      label: 'Extract',
      parameters: {},
      position: { x: 0, y: 0 },
    },
    {
      id: 'n2',
      operation: 'extract',
      label: nextNodeLabel(
        [
          {
            id: 'n1',
            operation: 'extract',
            label: 'Extract',
            parameters: {},
            position: { x: 0, y: 0 },
          },
        ],
        { operation: 'extract', label: 'Extract' },
      ),
      parameters: {},
      position: { x: 0, y: 160 },
    },
    {
      id: 'n3',
      operation: 'join',
      label: 'Join',
      parameters: {},
      position: { x: 260, y: 80 },
    },
    {
      id: 'n4',
      operation: 'filter',
      label: 'Filtra righe',
      parameters: {},
      position: { x: 520, y: 80 },
    },
  ];
  expect(nodes[1].label).toBe('Extract 2');
  let def: EtlDefinition = {
    version: 1,
    nodes: nodes.slice(0, 3),
    edges: [],
    output: null,
  };
  expect(resolveOutputNode(def.nodes, def.edges, def.output)).toBe('n3');
  def = connectNodes(def, 'n1', 'n3');
  def = connectNodes(def, 'n2', 'n3');
  expect(def.edges.map((edge) => edge.port)).toEqual(['left', 'right']);
  expect(def.output).toBe('n3');
  const swapped = swapJoinInputs(def, 'n3');
  expect(swapped.edges.map((edge) => edge.port)).toEqual(['right', 'left']);
  const withFilter = connectNodes(
    { ...def, nodes },
    'n3',
    'n4',
  );
  expect(withFilter.output).toBe('n4');
});

it('resolves all 8 perimeter handles (4 sides and 4 corners) geometrically and preserves explicit choices', () => {
  expect(PERIMETER_HANDLES).toEqual([
    'top',
    'top-right',
    'right',
    'bottom-right',
    'bottom',
    'bottom-left',
    'left',
    'top-left',
  ]);
  const origin = {
    id: 'a',
    operation: 'extract',
    label: 'A',
    parameters: {},
    position: { x: 100, y: 100 },
  };
  expect(
    resolveEdgeHandles(origin, {
      ...origin,
      id: 'b',
      position: { x: 300, y: 100 },
    }),
  ).toEqual({ sourceHandle: 'right', targetHandle: 'left' });
  expect(
    resolveEdgeHandles(origin, {
      ...origin,
      id: 'b',
      position: { x: 300, y: 300 },
    }),
  ).toEqual({ sourceHandle: 'bottom-right', targetHandle: 'top-left' });
  expect(
    resolveEdgeHandles(origin, {
      ...origin,
      id: 'b',
      position: { x: 100, y: 300 },
    }),
  ).toEqual({ sourceHandle: 'bottom', targetHandle: 'top' });
  expect(
    resolveEdgeHandles(
      origin,
      { ...origin, id: 'b', position: { x: 300, y: 100 } },
      { sourceHandle: 'top-right', targetHandle: 'bottom-left' },
    ),
  ).toEqual({ sourceHandle: 'top-right', targetHandle: 'bottom-left' });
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
      runs={[
        {
          id: 'job-1',
          status: 'failed',
          error: 'Node raw-uuid-abc123: connector missing',
          createdAt: '2026-10-24T10:00:00Z',
          result: null,
        },
      ]}
      nodes={nodes}
      previewNodeId="raw-uuid-abc123"
    />,
  );
  expect(container.textContent).not.toContain('raw-uuid-abc123');
  expect(container.textContent).not.toContain('raw-uuid-def456');
  expect(container.textContent).toContain('Nodi scollegati: Active Orders');
  expect(container.textContent).toContain('(Sales Feed)');
  expect(container.textContent).toContain(
    'Nodo "Sales Feed": connector missing',
  );
});

it('filters and collapses the lateral EtlCatalog and supports drag-and-drop and click addition', () => {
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
  fireEvent.click(screen.getByRole('button', { name: 'Join e unione' }));
  expect(
    screen.queryByRole('button', { name: 'Aggiungi Extract' }),
  ).toBeNull();
  const joinBtn = screen.getByRole('button', { name: 'Aggiungi Join' });
  const setData = vi.fn();
  fireEvent.dragStart(joinBtn.closest('[draggable="true"]')!, {
    dataTransfer: { setData, effectAllowed: '' },
  });
  expect(setData).toHaveBeenCalledWith(ETL_DRAG_MIME, 'join');
  fireEvent.click(joinBtn);
  expect(onAdd).toHaveBeenCalledWith('join');
  fireEvent.click(screen.getByRole('button', { name: 'Nascondi catalogo' }));
  expect(
    screen
      .getByRole('button', { name: 'Mostra catalogo' })
      .getAttribute('aria-expanded'),
  ).toBe('false');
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

it('does not apply an older preview after editing the graph', async () => {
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
  const { result } = renderHook(() => useEtlEditor(initial));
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
  act(() =>
    result.current.setEtl({ ...initial, name: 'Changed while pending' }),
  );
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
});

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
