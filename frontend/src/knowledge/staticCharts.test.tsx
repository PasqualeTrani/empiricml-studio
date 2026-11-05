import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChartView } from './ChartView';
import { useChartGeneration } from './useChartGeneration';
import { EMPTY_CHART, type ChartAsset } from './chartTypes';
import { api } from '../api';
import {
  cacheWindow,
  cachedWindow,
  retainTableCache,
  tableCacheUsage,
} from './tableCache';
import { requestTable, useTableWindow } from './useTableWindow';
import type { TableWindow } from './tableTypes';

vi.mock('../api', () => ({ api: vi.fn() }));
const asset: ChartAsset = {
  id: 'png',
  formatVersion: 2,
  chart: EMPTY_CHART,
  definition: { version: 2, nodes: [], edges: [], output: null },
  inputVersions: {},
  generatedAt: '2026-01-01T00:00:00Z',
  snapshot: { type: 'png', missing: 3, observations: 1000000 },
};
const window: TableWindow = {
  columns: [{ key: 'x', label: 'x' }],
  rows: [{ id: 0, values: { x: 1 } }],
  offset: 0,
  nextOffset: 1,
  columnOffset: 0,
  rowCount: 1,
  columnCount: 1,
};
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('uses the immutable image URL without observation rendering on geometry updates', () => {
  const loaded = vi.fn();
  const view = render(
    <ChartView asset={asset} notebookId="notebook" onImageLoad={loaded} />,
  );
  const image = screen.getByRole('img');
  expect(image.getAttribute('src')).toBe(
    '/api/v1/diagrams/notebook/charts/png/image',
  );
  expect(image.getAttribute('loading')).toBe('lazy');
  expect(image.getAttribute('decoding')).toBe('async');
  expect(image.getAttribute('width')).toBe('1600');
  fireEvent.load(image);
  expect(loaded).toHaveBeenCalledOnce();
  view.rerender(
    <ChartView asset={asset} notebookId="notebook" onImageLoad={loaded} />,
  );
  expect(screen.getByRole('img')).toBe(image);
  expect(api).not.toHaveBeenCalled();
});

it('invalidates previews on edits and failed regeneration even if the configuration is restored', async () => {
  const error = vi.fn();
  const hook = renderHook(
    ({ signature }) => useChartGeneration('notebook', signature, asset, error),
    { initialProps: { signature: 'original' } },
  );
  expect(hook.result.current.generated).toBe(asset);
  hook.rerender({ signature: 'changed' });
  hook.rerender({ signature: 'original' });
  expect(hook.result.current.generated).toBeNull();
  vi.mocked(api).mockRejectedValue(new Error('Failed'));
  await act(() => hook.result.current.generate());
  expect(hook.result.current.generated).toBeNull();
  expect(error).toHaveBeenLastCalledWith('Error: Failed');
});

it('evicts least recently used windows per table and across the Notebook', () => {
  const release = retainTableCache('cache');
  for (let index = 0; index < 6; index++)
    cacheWindow('cache', 'table', String(index), window);
  expect(cachedWindow('cache', '0')).toBeUndefined();
  expect(tableCacheUsage('cache').windows).toBe(5);
  const large = {
    ...window,
    rows: [{ id: 0, values: { x: 'x'.repeat(1024 * 1024) } }],
  };
  for (let index = 0; index < 20; index++)
    cacheWindow('cache', `table${index}`, `large${index}`, large);
  expect(tableCacheUsage('cache').bytes).toBeLessThanOrEqual(16 * 1024 * 1024);
  release();
  expect(tableCacheUsage('cache').windows).toBe(0);
});

it('cancels a server query when submission completes after the view closes', async () => {
  let resolve!: (value: unknown) => void;
  vi.mocked(api).mockImplementation((path) =>
    path.endsWith('/queries')
      ? (new Promise((done) => {
          resolve = done;
        }) as never)
      : (Promise.resolve(undefined) as never),
  );
  const controller = new AbortController();
  const pending = requestTable(
    'notebook',
    'table',
    { mode: 'rows' },
    controller.signal,
  );
  const rejected = expect(pending).rejects.toThrow('Aborted');
  controller.abort();
  resolve({ id: 'late-query', status: 'queued', result: null });
  await rejected;
  expect(api).toHaveBeenCalledWith('/diagrams/notebook/queries/late-query', {
    method: 'DELETE',
  });
});

it('ignores obsolete windows and keeps the current filter results', async () => {
  vi.useFakeTimers();
  let old!: (value: unknown) => void;
  vi.mocked(api).mockImplementation((path, options) => {
    if (options?.method === 'DELETE')
      return Promise.resolve(undefined) as never;
    if (options?.body?.toString().includes('"offset":0'))
      return new Promise((done) => {
        old = done;
      }) as never;
    return Promise.resolve({
      id: 'new',
      status: 'completed',
      result: { ...window, offset: 1 },
    }) as never;
  });
  const hook = renderHook(
    ({ offset }) =>
      useTableWindow('notebook', 'table', { mode: 'rows', offset }),
    { initialProps: { offset: 0 } },
  );
  await act(() => vi.advanceTimersByTimeAsync(100));
  hook.rerender({ offset: 1 });
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(hook.result.current?.value?.offset).toBe(1);
  await act(async () =>
    old({ id: 'old', status: 'completed', result: window }),
  );
  expect(hook.result.current?.value?.offset).toBe(1);
});
