import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Create } from './Create';
import { defaults } from './types';
import { navigateStudio } from '../knowledge/navigation';

vi.mock('./AuthoringFields', () => ({ AuthoringFields: () => null }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function setup(failure = '', environmentReady = true) {
  vi.useFakeTimers();
  const script = {
    ...defaults,
    id: 'script',
    projectId: 'project',
    revision: 3,
  };
  let ready = environmentReady;
  const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<unknown>>(
    async (url: string) => {
      if (
        (failure === 'save' && url.endsWith('/datasets')) ||
        (failure === 'connection' && url.includes('/datascript-runs/')) ||
        (failure === 'submission' && url.endsWith('/runs'))
      )
        throw new TypeError('Connection lost');
      let data: unknown = { producer: script, dataset: { id: 'dataset' } };
      if (url.endsWith('/python-environment')) {
        data = {
          activeVersion: ready ? 'environment' : null,
          operation: {
            status:
              failure === 'environment'
                ? 'failed'
                : ready
                  ? 'completed'
                  : 'queued',
            error: 'Environment failed',
          },
        };
        ready = true;
        if (failure === 'environment')
          (data as { activeVersion: null }).activeVersion = null;
      }
      if (url.endsWith('/runs')) data = { id: 'accepted', status: 'queued' };
      if (url.endsWith('/datascript-runs/accepted'))
        data = {
          id: 'accepted',
          status: failure === 'run' ? 'failed' : 'completed',
          error: 'Execution failed',
        };
      return { ok: true, status: 200, json: async () => data };
    },
  );
  vi.stubGlobal('fetch', fetch);
  const open = vi.fn(),
    close = vi.fn(),
    complete = vi.fn();
  render(
    <Create
      projectId="project"
      connectors={[]}
      onOpen={open}
      onClose={close}
      onComplete={complete}
    />,
  );
  return { fetch, open, close, complete, script };
}

it.each([true, false])(
  'saves, waits for Python and follows one accepted run (environment ready: %s)',
  async (ready) => {
    const state = setup('', ready);
    fireEvent.change(screen.getByLabelText('Descrizione'), {
      target: { value: 'Optional description' },
    });
    const form = screen
      .getByRole('button', { name: 'Crea Dataset' })
      .closest('form')!;
    await act(async () => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(screen.getByRole('status').textContent).toContain(
      'Generazione dataset in corso…',
    );
    expect(form.getAttribute('aria-busy')).toBe('true');
    expect((screen.getByLabelText('Nome') as HTMLInputElement).disabled).toBe(
      false,
    );
    expect(screen.getByLabelText('Nome').closest('fieldset')?.disabled).toBe(
      true,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    const navigate = vi.fn();
    await navigateStudio(navigate);
    expect(navigate).not.toHaveBeenCalled();
    expect(state.close).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });
    expect(state.complete).toHaveBeenCalledOnce();
    expect(state.open).not.toHaveBeenCalled();
    const writes = state.fetch.mock.calls.filter(
      ([, options]) => options?.method === 'POST',
    );
    expect(writes.map(([url]) => url)).toEqual([
      '/api/v1/projects/project/datasets',
      '/api/v1/datascripts/script/runs',
    ]);
    expect(JSON.parse(String(writes[1][1]?.body))).toEqual({ revision: 3 });
    expect(JSON.parse(String(writes[0][1]?.body)).description).toBe(
      'Optional description',
    );
  },
);

it('keeps the completed form after a failed save', async () => {
  const state = setup('save');
  fireEvent.change(screen.getByLabelText('Nome'), {
    target: { value: 'My source' },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Crea Dataset' }));
  });
  expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe(
    'My source',
  );
  expect(screen.getByRole('alert').textContent).toContain('Connection lost');
  expect(state.open).not.toHaveBeenCalled();
  expect(state.complete).not.toHaveBeenCalled();
});

it.each(['environment', 'submission', 'connection', 'run'])(
  'opens the saved editor after %s failure without resubmitting',
  async (failure) => {
    const state = setup(failure);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Crea Dataset' }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(state.open).toHaveBeenCalledWith(state.script, expect.any(String));
    expect(state.complete).not.toHaveBeenCalled();
    expect(
      state.fetch.mock.calls.filter(
        ([url, options]) => url.endsWith('/runs') && options?.method === 'POST',
      ),
    ).toHaveLength(failure === 'environment' ? 0 : 1);
  },
);
