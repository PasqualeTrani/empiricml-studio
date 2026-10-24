import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { datasetChoices } from './datasetChoices';
import { NodePanel } from './NodePanel';
import { OperationFields } from './OperationFields';
import { outputFilename, useEtlEditor } from './useEtlEditor';
import type { Etl, EtlDefinition } from './types';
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

it('connects explicit left and right inputs using keyboard-operable controls', () => {
  const definition: EtlDefinition = {
    version: 1,
    output: 'join',
    nodes: ['left', 'right', 'join'].map((id) => ({
      id,
      operation: id === 'join' ? 'join' : 'extract',
      label: id,
      parameters: {},
      position: { x: 0, y: 0 },
    })),
    edges: [],
  };
  const change = vi.fn();
  render(
    <NodePanel
      node={definition.nodes[2]}
      definition={definition}
      catalog={[]}
      connectors={[]}
      files={[]}
      onChange={change}
    />,
  );
  fireEvent.change(screen.getByLabelText('Nodo sorgente'), {
    target: { value: 'right' },
  });
  fireEvent.change(screen.getByLabelText('Ingresso'), {
    target: { value: 'right' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Collega' }));
  expect(change.mock.calls[0][0].edges[0]).toMatchObject({
    source: 'right',
    target: 'join',
    port: 'right',
  });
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
