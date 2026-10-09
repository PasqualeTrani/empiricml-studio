import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ComparisonPanel } from './ComparisonPanel';
import type { Laboratory } from '../types/empiric';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const response = (body: unknown) => ({
  ok: true,
  status: 200,
  json: async () => body,
});
afterEach(() => vi.unstubAllGlobals());

const laboratory = {
  id: 'lab',
  comparisonDetail: 'Threshold',
  experiments: [
    { id: 'a', name: 'Reference', status: 'completed' },
    { id: 'b', name: 'Old candidate', status: 'completed' },
    { id: 'c', name: 'New candidate', status: 'completed' },
  ],
} as unknown as Laboratory;

function beginComparison() {
  const view = render(<ComparisonPanel laboratory={laboratory} />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Riferimento' }), {
    target: { value: 'a' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: 'Candidato' }), {
    target: { value: 'b' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confronta' }));
  return view;
}

it('does not show an old comparison verdict after selecting another candidate', async () => {
  const pending = deferred<ReturnType<typeof response>>();
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(pending.promise));
  beginComparison();
  fireEvent.change(screen.getByRole('combobox', { name: 'Candidato' }), {
    target: { value: 'c' },
  });
  await act(async () => {
    pending.resolve(
      response({
        passed: true,
        metrics: {
          RMSE: {
            passed: true,
            improvementPercent: 50,
            worseFolds: 0,
            pValue: null,
          },
        },
      }),
    );
    await pending.promise;
  });
  expect(
    screen.queryByRole('table', { name: 'Confronto delle metriche' }),
  ).toBeNull();
});

it('does not show an obsolete comparison error after selecting another candidate', async () => {
  const pending = deferred<ReturnType<typeof response>>();
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(pending.promise));
  beginComparison();
  fireEvent.change(screen.getByRole('combobox', { name: 'Candidato' }), {
    target: { value: 'c' },
  });
  await act(async () => {
    pending.reject(new Error('Old comparison failed'));
  });
  expect(screen.queryByRole('alert')).toBeNull();
});

const verdict = {
  passed: true,
  metrics: {
    RMSE: { passed: true, improvementPercent: 50, worseFolds: 0, pValue: null },
  },
};

it('keeps the current comparison busy when an obsolete request finishes', async () => {
  const old = deferred<ReturnType<typeof response>>();
  const current = deferred<ReturnType<typeof response>>();
  const fetch = vi
    .fn()
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(current.promise);
  vi.stubGlobal('fetch', fetch);
  beginComparison();
  fireEvent.change(screen.getByRole('combobox', { name: 'Riferimento' }), {
    target: { value: 'c' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confronta' }));
  await act(async () => {
    old.resolve(response(verdict));
  });
  expect(screen.queryByRole('table')).toBeNull();
  expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  await act(async () => {
    current.resolve(response(verdict));
  });
  expect(
    screen.getByRole('table', { name: 'Confronto delle metriche' }),
  ).toBeTruthy();
  expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(
    false,
  );
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    referenceId: 'c',
    candidateId: 'b',
  });
});

it('clears current feedback immediately when selections change', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockRejectedValueOnce(new Error('Current failure'))
      .mockResolvedValue(response(verdict)),
  );
  beginComparison();
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: 'Candidato' }), {
    target: { value: 'c' },
  });
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Confronta' }));
  expect(await screen.findByRole('table')).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: 'Candidato' }), {
    target: { value: 'b' },
  });
  expect(screen.queryByRole('table')).toBeNull();
});

it.each(['laboratory', 'unmount'])(
  'suppresses pending responses after %s changes',
  async (change) => {
    const pending = deferred<ReturnType<typeof response>>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(pending.promise));
    const view = beginComparison();
    if (change === 'laboratory')
      view.rerender(
        <ComparisonPanel laboratory={{ ...laboratory, id: 'new-lab' }} />,
      );
    else view.unmount();
    await act(async () => {
      pending.resolve(response(verdict));
    });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  },
);
