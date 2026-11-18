import { datasetChoices } from './datasetChoices';
import type { Dataset } from '../types/empiric';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DatasetForm } from './DatasetForm';
import { ExtractFields } from './ExtractFields';
import type { ProjectDataset } from './types';

const dataset: ProjectDataset = {
  id: 'dataset',
  projectId: 'project',
  name: 'Daily readings',
  description: '',
  origin: 'datascript',
  source: { datascriptId: 'producer' },
  currentVersionId: 'version',
  currentVersion: null,
  operation: null,
  updatedAt: '2026-01-01T00:00:00Z',
  datasetSettings: { partitionMode: 'version', granularity: 'day', cron: null },
  sizeBytes: 1000000,
};
afterEach(() => vi.unstubAllGlobals());

it('opens file previews only from the context menu and preserves the folder', async () => {
  const partition = {
    logicalPath: 'v1/data.parquet',
    versionId: 'version',
    sizeBytes: 1000000,
    createdAt: dataset.updatedAt,
    updatedAt: dataset.updatedAt,
  };
  const fetch = vi.fn(async (path: string) => ({
    ok: true,
    json: async () =>
      path.endsWith('/tree')
        ? [partition]
        : !path.includes('/preview')
          ? dataset
          : {
              ...partition,
              columns: [{ name: 'value', type: 'Int64' }],
              rows: [],
            },
  }));
  vi.stubGlobal('fetch', fetch);
  render(<DatasetForm initial={dataset} />);
  fireEvent.click(await screen.findByText('v1'));
  const file = screen.getByText('data.parquet');
  fireEvent.click(file);
  expect(screen.queryByRole('tab')).toBeNull();
  expect(fetch.mock.calls.some(([path]) => path.includes('/preview'))).toBe(
    false,
  );
  fireEvent.contextMenu(file);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Anteprima dati' }));
  expect(
    await screen.findByRole('columnheader', { name: /value.*Int64/ }),
  ).toBeTruthy();
  expect(
    fetch.mock.calls.filter(([path]) =>
      path.endsWith('/preview?versionId=version'),
    ),
  ).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Chiudi finestra' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByText('data.parquet')).toBeTruthy();
});

it('selects all partitions without discarding the Extract dataset', () => {
  const change = vi.fn();
  render(
    <ExtractFields
      values={{ datasetId: dataset.id }}
      datasets={[dataset]}
      onChange={change}
    />,
  );
  fireEvent.change(screen.getByLabelText('Lettura dataset'), {
    target: { value: 'all' },
  });
  expect(change).toHaveBeenCalledWith({
    datasetId: dataset.id,
    readMode: 'all',
  });
});

it('offers an empty latest partition when all partitions still contain training rows', () => {
  const current = {
    id: 'current',
    projectId: 'project',
    latestVersion: true,
    rows: 0,
    hasNonemptyPartitions: true,
  } as Dataset;
  expect(datasetChoices([current], 'project')).toEqual([current]);
});

it('cancels obsolete previews and ignores late responses after selecting another version', async () => {
  const { DatasetPreview } = await import('./DatasetPreview');
  let resolveFirst!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => {
    resolveFirst = resolve;
  });
  const fetch = vi.fn((path: string) =>
    path.includes('first')
      ? first
      : Promise.resolve(
          new Response(
            JSON.stringify({
              logicalPath: 'v2/data.parquet',
              columns: [{ name: 'value', type: 'Int64' }],
              rows: [{ value: 22 }],
            }),
          ),
        ),
  );
  vi.stubGlobal('fetch', fetch);
  const close = vi.fn();
  const { rerender } = render(
    <DatasetPreview dataset={dataset} versionId="first" onClose={close} />,
  );
  expect(screen.getByRole('status').textContent).toContain('Caricamento');
  const signal = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1]
    .signal!;
  rerender(
    <DatasetPreview dataset={dataset} versionId="second" onClose={close} />,
  );
  expect(signal.aborted).toBe(true);
  await screen.findByText('22');
  resolveFirst(
    new Response(
      JSON.stringify({
        logicalPath: 'v1/data.parquet',
        columns: [{ name: 'value', type: 'Int64' }],
        rows: [{ value: 11 }],
      }),
    ),
  );
  await waitFor(() => expect(screen.queryByText('11')).toBeNull());
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
});

it('reports preview errors and empty datasets without losing the window close action', async () => {
  const { DatasetPreview } = await import('./DatasetPreview');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Version unavailable' }), {
        status: 404,
      }),
    )
    .mockResolvedValueOnce(new Response('null'));
  vi.stubGlobal('fetch', fetch);
  const { rerender } = render(
    <DatasetPreview dataset={dataset} versionId="old" onClose={vi.fn()} />,
  );
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Version unavailable',
  );
  rerender(<DatasetPreview dataset={dataset} onClose={vi.fn()} />);
  expect(await screen.findByText('Nessuna generazione riuscita.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Chiudi finestra' })).toBeTruthy();
});
