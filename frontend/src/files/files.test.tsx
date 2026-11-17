import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FileCollection } from './Collection';

afterEach(() => vi.unstubAllGlobals());
it('uploads one file per request and keeps successes when another upload fails', async () => {
  const uploads: File[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method !== 'POST')
        return { ok: true, status: 200, json: async () => [] };
      const file = (options.body as FormData).get('file') as File;
      uploads.push(file);
      const id = String(uploads.length);
      return file.name === 'broken'
        ? {
            ok: false,
            status: 413,
            json: async () => ({ detail: 'Too large' }),
          }
        : {
            ok: true,
            status: 201,
            json: async () => ({
              id,
              name: file.name,
              size: file.size,
              createdAt: '2026-11-15T12:00:00Z',
            }),
          };
    }),
  );
  const actions = document.createElement('div');
  document.body.append(actions);
  render(<FileCollection projectId="project" actions={actions} />);
  expect(actions.querySelector('button')?.className).toBe('btn-secondary');
  expect(actions.querySelector('svg')?.getAttribute('width')).toBe('16');
  await screen.findByText(/Nessun file/);
  fireEvent.change(screen.getByLabelText('Carica file'), {
    target: {
      files: [
        new File(['one'], 'same'),
        new File(['bad'], 'broken'),
        new File(['two'], 'same'),
      ],
    },
  });
  expect(screen.getAllByRole('row', { name: 'same' })).toHaveLength(2);
  expect(screen.getAllByRole('status')).toHaveLength(3);
  await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));
  fireEvent.contextMenu(screen.getAllByRole('row', { name: 'same' })[0]);
  expect(screen.getByRole('menuitem', { name: 'Download' })).toBeTruthy();
  expect(uploads.map((file) => file.name)).toEqual(['same', 'broken', 'same']);
  expect(screen.getByRole('alert').textContent).toContain('broken');
  actions.remove();
});

it('keeps uploads across collection unmounts and retries only the failed file', async () => {
  const { resourceOperations } = await import('../hooks/resourceOperations');
  const pending: ((value: unknown) => void)[] = [];
  const fetch = vi.fn((_url: string, options?: RequestInit) =>
    options?.method === 'POST'
      ? new Promise((resolve) => pending.push(resolve))
      : Promise.resolve({ ok: true, status: 200, json: async () => [] }),
  );
  vi.stubGlobal('fetch', fetch);
  const first = render(<FileCollection projectId="survives" />);
  await screen.findByText(/Nessun file/);
  fireEvent.change(screen.getByLabelText('Carica file'), {
    target: {
      files: [new File(['a'], 'duplicate'), new File(['b'], 'duplicate')],
    },
  });
  expect(screen.getAllByRole('row', { name: 'duplicate' })).toHaveLength(2);
  expect(resourceOperations.browserBusy).toBe(true);
  first.unmount();
  await act(async () => {
    pending[0]({
      ok: true,
      status: 201,
      json: async () => ({
        id: 'uploaded',
        projectId: 'survives',
        name: 'duplicate',
        size: 1,
        createdAt: '',
      }),
    });
    pending[1]({
      ok: false,
      status: 500,
      json: async () => ({ detail: 'Failed upload' }),
    });
  });
  render(<FileCollection projectId="survives" />);
  expect(screen.getAllByRole('row', { name: 'duplicate' })).toHaveLength(2);
  expect(resourceOperations.browserBusy).toBe(false);
  fireEvent.contextMenu(screen.getByRole('alert').closest('tr')!);
  expect(screen.queryByRole('menuitem', { name: 'Download' })).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Riprova' }));
  expect(pending).toHaveLength(3);
  expect(
    within(screen.getByRole('table', { name: 'Files' })).getAllByRole('status'),
  ).toHaveLength(1);
  await act(async () =>
    pending[2]({
      ok: false,
      status: 500,
      json: async () => ({ detail: 'Still failed' }),
    }),
  );
  fireEvent.contextMenu(screen.getByRole('alert').closest('tr')!);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rimuovi' }));
  expect(screen.getAllByRole('row', { name: 'duplicate' })).toHaveLength(1);
  expect(screen.queryByRole('alert')).toBeNull();
});
