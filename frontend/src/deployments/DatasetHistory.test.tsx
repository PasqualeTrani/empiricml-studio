import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DatasetHistory } from './DatasetHistory';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('allows explicitly reopening the same historical snapshot after its lease expires', async () => {
  vi.useFakeTimers();
  let renewals = 0;
  const version = {
    id: 'historical-version',
    name: 'History',
    rows: 1,
    columns: [{ name: 'x', type: 'Int64' }],
    preview: [{ x: 17 }],
    createdAt: '2026-11-08T00:00:00Z',
    protections: [],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      if (options?.method === 'DELETE')
        return new Response(null, { status: 204 });
      if (path.endsWith('/snapshot-leases')) {
        renewals += 1;
        return renewals === 2
          ? new Response(
              JSON.stringify({ detail: 'Snapshot protection expired' }),
              { status: 409 },
            )
          : new Response(JSON.stringify({ id: `lease-${renewals}` }));
      }
      const result = path.includes('/history?')
        ? { total: 1, items: [version] }
        : path.includes('/datasets/')
          ? version
          : path.endsWith('/cron/preview')
            ? { occurrences: [] }
            : {
                cron: '0 0 * * *',
                timezone: 'UTC',
                revision: 0,
                paused: true,
                controlledBy: [],
              };
      return new Response(JSON.stringify(result));
    }),
  );
  render(
    <DatasetHistory
      dataset={{
        id: 'dataset-one',
        name: 'History',
        projectId: 'project-one',
        description: '',
        origin: 'connector',
        source: {},
        currentVersionId: null,
        currentVersion: null,
        operation: null,
        updatedAt: version.createdAt,
      }}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  fireEvent.click(screen.getByText('Versioni (1)'));
  fireEvent.click(screen.getByRole('button', { name: /1 righe/ }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(screen.getByRole('alert').textContent).toContain(
    'Aggiorna esplicitamente',
  );
  fireEvent.click(screen.getByRole('button', { name: /1 righe/ }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(renewals).toBe(3);
});
