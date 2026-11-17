import { act, renderHook } from '@testing-library/react';
import { useProjectData } from '../etl/useProjectData';
import { afterEach, expect, it, vi } from 'vitest';
import { ResourceOperations, resourceOperations } from './resourceOperations';
import type { ProjectDataset } from '../etl/types';
import type { Datascript } from '../datascripts/types';

const dataset = {
  id: 'dataset',
  projectId: 'project',
  name: 'Source',
  source: { datascriptId: 'script' },
  operation: null,
  description: '',
  origin: 'datascript',
  currentVersionId: null,
  currentVersion: null,
  updatedAt: '',
} as ProjectDataset;
const script = {
  id: 'script',
  projectId: 'project',
  revision: 1,
} as Datascript;
const response = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('retains accepted jobs across lagging polls and reconstructs terminal states from the server', async () => {
  const operations = new ResourceOperations();
  const fetch = vi.fn(async (url: string) =>
    response(
      url.endsWith('/python-environment')
        ? { activeVersion: 'env', operation: { status: 'completed' } }
        : { id: 'job', status: 'queued' },
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const first = operations.generate(dataset, script);
  await operations.generate(dataset, script);
  await first;
  expect(
    fetch.mock.calls.filter(([url]) => url.endsWith('/runs')),
  ).toHaveLength(1);
  expect(operations.browserBusy).toBe(false);
  operations.reconcile([dataset], []);
  expect(operations.presentation(dataset).status).toBe('loading');
  expect(operations.datasets('project', [dataset])).toHaveLength(1);
  expect(operations.datasets('other', [])).toEqual([]);
  for (const status of [
    'queued',
    'running',
    'completed',
    'failed',
    'interrupted',
  ]) {
    const server = {
      ...dataset,
      operation: {
        id: 'job',
        status,
        error: status === 'failed' ? 'Broken source' : null,
      },
    };
    operations.reconcile([server], []);
    expect(operations.presentation(server).status).toBe(
      ['queued', 'running'].includes(status)
        ? 'loading'
        : status === 'completed'
          ? 'ready'
          : 'error',
    );
    expect(new ResourceOperations().presentation(server)).toEqual(
      operations.presentation(server),
    );
  }
});

it('continues environment preparation without subscribers and releases the browser guard on acceptance', async () => {
  vi.useFakeTimers();
  const operations = new ResourceOperations();
  let ready = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      response(
        url.endsWith('/python-environment')
          ? {
              activeVersion: ready ? 'env' : null,
              operation: { status: 'queued' },
            }
          : { id: 'accepted' },
      ),
    ),
  );
  const unsubscribe = operations.subscribe(vi.fn());
  const pending = operations.generate(dataset, script);
  await vi.advanceTimersByTimeAsync(0);
  expect(operations.browserBusy).toBe(true);
  unsubscribe();
  ready = true;
  await vi.advanceTimersByTimeAsync(1500);
  await pending;
  expect(operations.browserBusy).toBe(false);
  expect(operations.presentation(dataset).status).toBe('loading');
});

it('checks the server before retrying an uncertain submission and never duplicates an active job', async () => {
  const operations = new ResourceOperations();
  const fetch = vi.fn(async (url: string) => {
    if (url.includes('/project-datasets/'))
      return response({
        ...dataset,
        operation: { id: 'accepted', status: 'running' },
      });
    if (url.endsWith('/runs')) throw new Error('Response lost');
    return response({
      activeVersion: 'env',
      operation: { status: 'completed' },
    });
  });
  vi.stubGlobal('fetch', fetch);
  await operations.generate(dataset, script);
  expect(operations.presentation(dataset).status).toBe('error');
  await operations.generate(dataset);
  expect(operations.presentation(dataset).status).toBe('loading');
  expect(
    fetch.mock.calls.filter(([url]) => url.endsWith('/runs')),
  ).toHaveLength(1);
});

it('keeps edited names current, clears local errors on a new server job and never resurrects deleted rows', async () => {
  const operations = new ResourceOperations();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('Offline');
    }),
  );
  await operations.generate(dataset, script);
  const renamed = { ...dataset, name: 'Renamed' };
  expect(operations.datasets('project', [renamed])[0].name).toBe('Renamed');
  const running = {
    ...renamed,
    operation: { id: 'new-job', status: 'running', error: null },
  };
  operations.reconcile([running], []);
  expect(operations.presentation(running).status).toBe('loading');
  operations.removeResource(dataset.id);
  expect(operations.datasets('project', [renamed])).toEqual([]);
});

it('retains the accepted row on polling errors without submitting another job', async () => {
  vi.useFakeTimers();
  let failPoll = false;
  const fetch = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/python-environment'))
      return response({
        activeVersion: 'env',
        operation: { status: 'completed' },
      });
    if (options?.method === 'POST') return response({ id: 'accepted' });
    if (failPoll && url.endsWith('/datasets'))
      throw new Error('Polling unavailable');
    return response([]);
  });
  vi.stubGlobal('fetch', fetch);
  const view = renderHook(() =>
    useProjectData({ projectId: 'project', onOpen: vi.fn() }),
  );
  try {
    await act(async () => {
      await resourceOperations.generate(dataset, script);
    });
    failPoll = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(view.result.current.error).toContain('Polling unavailable');
    expect(view.result.current.datasets).toHaveLength(1);
    expect(
      resourceOperations.presentation(view.result.current.datasets[0]).status,
    ).toBe('loading');
    expect(
      fetch.mock.calls.filter(([, options]) => options?.method === 'POST'),
    ).toHaveLength(1);
  } finally {
    view.unmount();
    resourceOperations.generations.clear();
  }
});
