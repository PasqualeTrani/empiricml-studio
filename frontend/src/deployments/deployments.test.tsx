import { DatasetSnapshot } from './DatasetSnapshot';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ScheduleEditor } from './ScheduleEditor';
import { DeployDialog } from './DeployDialog';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each([
  [0, 'Europe/Rome'],
  [4, 'UTC'],
])(
  'proposes the browser timezone only for a new schedule at revision %s',
  async (revision, timezone) => {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...options,
      timeZone: 'Europe/Rome',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (path: string) =>
          new Response(
            JSON.stringify(
              path.endsWith('/cron/preview')
                ? { occurrences: [] }
                : {
                    cron: '0 0 * * *',
                    timezone: 'UTC',
                    revision,
                    paused: true,
                    controlledBy: [],
                    effective: false,
                  },
            ),
          ),
      ),
    );
    render(<ScheduleEditor resourceId="source-one" />);
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Fuso orario IANA') as HTMLInputElement).value,
      ).toBe(timezone),
    );
  },
);

it('keeps local schedule edits and sends the accepted revision with explicit pause state', async () => {
  const requests: { path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      const body = options?.body ? JSON.parse(String(options.body)) : null;
      requests.push({ path, body });
      const result = path.endsWith('/cron/preview')
        ? { occurrences: ['2026-11-09T06:00:00+00:00'] }
        : {
            cron: '0 6 * * *',
            timezone: 'UTC',
            revision: 4,
            paused: false,
            controlledBy: ['deployment-one'],
            effective: false,
          };
      return new Response(JSON.stringify(result));
    }),
  );
  const view = render(<ScheduleEditor resourceId="etl-one" />);
  await screen.findByDisplayValue('0 6 * * *');
  fireEvent.click(screen.getByText('Pianificazione autonoma'));
  fireEvent.change(screen.getByLabelText('Cron (cinque campi)'), {
    target: { value: '0 8 * * *' },
  });
  view.rerender(<ScheduleEditor resourceId="etl-one" />);
  expect(screen.getByDisplayValue('0 8 * * *')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('In pausa'));
  fireEvent.click(screen.getByRole('button', { name: 'Salva pianificazione' }));
  await waitFor(() =>
    expect(
      requests.some(
        (request) =>
          JSON.stringify(request.body) ===
          JSON.stringify({
            cron: '0 8 * * *',
            timezone: 'UTC',
            revision: 4,
            paused: true,
          }),
      ),
    ).toBe(true),
  );
});

it('retains the deployment idempotency key after a lost response and preserves form input', async () => {
  const accepted: Record<string, unknown>[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options?: RequestInit) => {
      if (path.endsWith('/etls'))
        return new Response(
          JSON.stringify([{ id: 'etl-one', name: 'Training source' }]),
        );
      if (path.endsWith('/cron/preview'))
        return new Response(JSON.stringify({ occurrences: [] }));
      if (path.endsWith('/deployments/preview'))
        return new Response(
          JSON.stringify({ resources: {}, replacedSchedules: [] }),
        );
      accepted.push(JSON.parse(String(options?.body)));
      return new Response(JSON.stringify({ detail: 'Connection lost' }), {
        status: 503,
      });
    }),
  );
  const onClose = vi.fn();
  render(
    <DeployDialog
      projectId="project-one"
      experimentId="experiment-one"
      onClose={onClose}
    />,
  );
  await screen.findAllByText('Training source');
  fireEvent.change(screen.getByLabelText('Nome'), {
    target: { value: 'Production model' },
  });
  fireEvent.change(screen.getByLabelText('ETL di training'), {
    target: { value: 'etl-one' },
  });
  fireEvent.change(screen.getByLabelText('ETL di inferenza'), {
    target: { value: 'etl-one' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Crea deploy' }));
  await screen.findByText('Error: Connection lost');
  fireEvent.click(screen.getByRole('button', { name: 'Crea deploy' }));
  await waitFor(() => expect(accepted).toHaveLength(2));
  expect(accepted[0].requestId).toBe(accepted[1].requestId);
  expect(screen.getByDisplayValue('Production model')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => {});
});

it('keeps the viewed dataset snapshot through polling and requires explicit refresh after lease expiry', async () => {
  vi.useFakeTimers();
  let renewals = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, options?: RequestInit) => {
      if (options?.method === 'DELETE')
        return new Response(null, { status: 204 });
      renewals += 1;
      return renewals === 2
        ? new Response(
            JSON.stringify({ detail: 'Snapshot protection expired' }),
            { status: 409 },
          )
        : new Response(JSON.stringify({ id: 'lease-' + renewals }));
    }),
  );
  const version = {
    id: 'version-one',
    name: 'Data',
    rows: 1,
    columns: [{ name: 'x', type: 'Int64' }],
    preview: [{ x: 17 }],
    projectDatasetId: 'dataset-one',
    projectId: 'project-one',
    createdAt: '2026-11-08T00:00:00Z',
    path: 'version-one.parquet',
  };
  const dataset = {
    id: 'dataset-one',
    name: 'Data',
    projectId: 'project-one',
    description: '',
    origin: 'connector' as const,
    source: {},
    currentVersionId: version.id,
    currentVersion: version,
    operation: null,
    updatedAt: version.createdAt,
  };
  const view = render(<DatasetSnapshot initial={dataset} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  view.rerender(
    <DatasetSnapshot
      initial={{
        ...dataset,
        currentVersionId: 'version-two',
        currentVersion: { ...version, id: 'version-two', preview: [{ x: 29 }] },
      }}
    />,
  );
  expect(screen.getByText('17')).toBeTruthy();
  expect(screen.queryByText('29')).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(screen.getByRole('alert').textContent).toContain(
    'Aggiorna esplicitamente',
  );
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Aggiorna anteprima alla versione corrente',
    }),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByText('29')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
