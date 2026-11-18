import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useEtlPreview } from './useEtlPreview';
import { useEtlSchemas } from './useEtlSchemas';
import { ColumnPicker } from './ColumnPicker';
import { NodePanel } from './NodePanel';
import { allNodesReachOutput, hasRequiredInputs } from './etlGraphHelpers';
import { useEtlEditor } from './useEtlEditor';
import type { Etl, EtlDefinition, EtlNode, EtlSchemas } from './types';

const source: EtlNode = {
  id: 'source',
  operation: 'extract',
  label: 'Source',
  parameters: { datasetId: 'data' },
  position: { x: 0, y: 0 },
};
const definition: EtlDefinition = {
  version: 2,
  nodes: [
    source,
    {
      ...source,
      id: 'select',
      operation: 'select',
      parameters: { columns: ['x'] },
    },
  ],
  edges: [{ id: 'edge', source: 'source', target: 'select', port: 'input' }],
  output: 'select',
};
const columns = [
  { name: ' x ', type: 'Int64' },
  { name: 'other', type: 'String' },
];
const response = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
const schemas: EtlSchemas = {
  inputVersions: { data: 'v1' },
  nodes: {
    source: { inputs: [], output: columns, issue: null },
    select: {
      inputs: [{ source: 'source', port: 'input', columns }],
      output: columns,
      issue: null,
    },
  },
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('debounces semantic changes, preserves unaffected branches and rejects obsolete responses', async () => {
  vi.useFakeTimers();
  const pending: ((data: unknown) => void)[] = [];
  const fetch = vi.fn(() => new Promise((resolve) => pending.push(resolve)));
  vi.stubGlobal('fetch', fetch);
  const hook = renderHook(
    ({ graph, versions }) => useEtlSchemas('etl', graph, versions),
    { initialProps: { graph: definition, versions: '[["data","v1"]]' } },
  );
  await act(async () => vi.advanceTimersByTime(300));
  await act(async () => pending[0](response(schemas)));
  expect(hook.result.current.nodes.select.output).toEqual(columns);
  hook.rerender({
    graph: {
      ...definition,
      annotations: { shapes: [], connections: [] },
      layout: { flowOrigins: { source: { x: 24, y: -48 } } },
      nodes: definition.nodes.map((node) => ({
        ...node,
        label: 'Renamed',
        position: { x: 99, y: 99 },
      })),
    },
    versions: '[["data","v1"]]',
  });
  await act(async () => vi.advanceTimersByTime(300));
  expect(fetch).toHaveBeenCalledTimes(1);
  const changed = {
    ...definition,
    nodes: [
      source,
      { ...definition.nodes[1], parameters: { columns: ['other'] } },
    ],
  };
  hook.rerender({ graph: changed, versions: '[["data","v1"]]' });
  expect(hook.result.current.nodes.select).toBeUndefined();
  expect(hook.result.current.nodes.source.output).toEqual(columns);
  await act(async () => vi.advanceTimersByTime(300));
  hook.rerender({ graph: changed, versions: '[["data","v2"]]' });
  expect(hook.result.current.nodes.source).toBeUndefined();
  await act(async () => vi.advanceTimersByTime(300));
  await act(async () =>
    pending[2](
      response({
        ...schemas,
        nodes: {
          ...schemas.nodes,
          select: { ...schemas.nodes.select, output: [columns[1]] },
        },
      }),
    ),
  );
  await act(async () => pending[1](response(schemas)));
  expect(hook.result.current.nodes.select.output).toEqual([columns[1]]);
});

it('preserves exact names and makes unavailable selections replaceable', () => {
  const change = vi.fn();
  const view = render(
    <ColumnPicker columns={columns} value="removed" onChange={change} />,
  );
  expect(screen.queryByRole('searchbox')).toBeNull();
  fireEvent.click(screen.getByRole('combobox'));
  expect(
    screen.getByRole('option', { name: 'removed · Non disponibile' }),
  ).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' x ' } });
  expect(screen.queryByRole('option', { name: 'other' })).toBeNull();
  fireEvent.click(screen.getByRole('option', { name: 'x' }));
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(change).toHaveBeenCalledWith(' x ');
  view.rerender(
    <ColumnPicker columns={columns} value=" x " onChange={change} />,
  );
  expect(screen.getByRole('combobox').getAttribute('aria-invalid')).toBe(
    'false',
  );
  fireEvent.click(screen.getByRole('combobox'));
  fireEvent.click(screen.getByRole('option', { name: 'Seleziona colonna' }));
  expect(change).toHaveBeenLastCalledWith('');
});

it('recognizes required graph inputs and confirms node configuration locally', () => {
  const join = { ...source, operation: 'join' };
  expect(hasRequiredInputs(source, [])).toBe(true);
  expect(
    hasRequiredInputs(join, [
      { id: 'one', source: 'other', target: source.id, port: 'left' },
    ]),
  ).toBe(false);
  const confirm = vi.fn();
  render(
    <NodePanel
      node={join}
      catalog={[]}
      datasets={[]}
      onClose={vi.fn()}
      onConfirm={confirm}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Conferma' }));
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({ configured: true }),
  );
});

it.each(['success', 'failure'])(
  'shows preview loading during submission and ignores an obsolete %s',
  async (outcome) => {
    let finish!: (response: unknown) => void;
    let fail!: (error: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((_, options) =>
        options?.method === 'POST'
          ? new Promise((resolve, reject) => {
              finish = resolve;
              fail = reject;
            })
          : Promise.resolve(response([])),
      ),
    );
    const initial = {
      id: 'etl',
      name: 'ETL',
      description: '',
      definition,
    } as Etl;
    const hook = renderHook(({ version }) => useEtlEditor(initial, version), {
      initialProps: { version: 'v1' },
    });
    let request!: Promise<void>;
    act(() => {
      request = hook.result.current.submit('preview', 'source');
    });
    expect(hook.result.current.previewLoading).toBe(true);
    hook.rerender({ version: 'v2' });
    expect(hook.result.current.previewLoading).toBe(false);
    await act(async () => {
      if (outcome === 'success')
        finish(response({ id: 'old', status: 'queued' }));
      else fail(new Error('Old submission error'));
      await request;
    });
    expect(hook.result.current.previewJob).toBeNull();
    expect(hook.result.current.error).toBe('');
  },
);

it('blocks execution when valid nodes are disconnected from the output', () => {
  expect(allNodesReachOutput(definition)).toBe(true);
  expect(
    allNodesReachOutput({
      ...definition,
      nodes: [...definition.nodes, { ...source, id: 'disconnected' }],
    }),
  ).toBe(false);
  expect(allNodesReachOutput({ ...definition, output: null })).toBe(false);
});

it('ends preview loading on submission failure and keeps the error at the results section', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((_, options) =>
      options?.method === 'POST'
        ? Promise.resolve({
            ok: false,
            json: async () => ({ detail: 'Preview unavailable' }),
          })
        : Promise.resolve(response([])),
    ),
  );
  const initial = {
    id: 'etl',
    name: 'ETL',
    description: '',
    definition,
  } as Etl;
  const hook = renderHook(() => useEtlEditor(initial));
  await act(() => hook.result.current.submit('preview', 'source'));
  expect(hook.result.current.previewLoading).toBe(false);
  expect(hook.result.current.previewError).toContain('Preview unavailable');
  expect(hook.result.current.preview).toBeNull();
});

it('keeps a pending preview valid across annotation and layout edits', async () => {
  let resolve!: (value: unknown) => void;
  const fetch = vi.fn(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  vi.stubGlobal('fetch', fetch);
  const hook = renderHook(({ graph }) => useEtlPreview('etl', graph, ''), {
    initialProps: { graph: definition },
  });
  let pending!: Promise<boolean>;
  act(() => {
    pending = hook.result.current.submit({}, 'source');
  });
  hook.rerender({
    graph: {
      ...definition,
      annotations: { shapes: [], connections: [] },
      layout: { flowOrigins: { source: { x: 24, y: -48 } } },
    },
  });
  expect(hook.result.current.loading).toBe(true);
  await act(async () => {
    resolve(
      response({
        id: 'job',
        status: 'completed',
        result: { columns, rows: [], disconnected: [] },
      }),
    );
    await pending;
  });
  expect(hook.result.current.preview?.nodeId).toBe('source');
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('invalidates only the pipeline branch when a new successful training arrives', async () => {
  vi.useFakeTimers();
  const graph = {
    ...definition,
    nodes: [
      source,
      {
        ...definition.nodes[1],
        operation: 'pipeline',
        parameters: { pipelineId: 'model', predictionColumn: 'prediction' },
      },
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response(schemas)),
  );
  const hook = renderHook(
    ({ versions }) => useEtlSchemas('etl', graph, versions),
    { initialProps: { versions: '[["data","v1"],["model","run1"]]' } },
  );
  await act(async () => vi.advanceTimersByTime(300));
  expect(hook.result.current.nodes.select.output).toEqual(columns);
  hook.rerender({ versions: '[["data","v1"],["model","run2"]]' });
  expect(hook.result.current.nodes.select).toBeUndefined();
  expect(hook.result.current.nodes.source.output).toEqual(columns);
});
