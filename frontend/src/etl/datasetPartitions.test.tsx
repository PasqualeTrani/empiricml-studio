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

it('keeps one preview per visit across tabs and redraws only on explicit refresh', async () => {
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
        : path.endsWith('/preview')
          ? {
              ...partition,
              columns: [{ name: 'value', type: 'Int64' }],
              rows: [],
            }
          : dataset,
  }));
  vi.stubGlobal('fetch', fetch);
  render(<DatasetForm initial={dataset} onClose={vi.fn()} />);
  await screen.findByText('v1');
  expect(screen.getAllByRole('tab')).toHaveLength(2);
  fireEvent.click(screen.getByText('v1'));
  expect(screen.getByText('data.parquet')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Anteprima' }));
  expect(screen.getByRole('columnheader', { name: 'value' })).toBeTruthy();
  expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
  fireEvent.click(screen.getByRole('tab', { name: 'Alberatura' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Anteprima' }));
  expect(
    fetch.mock.calls.filter(([path]) => path.endsWith('/preview')),
  ).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Aggiorna' }));
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([path]) => path.endsWith('/preview')),
    ).toHaveLength(2),
  );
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
