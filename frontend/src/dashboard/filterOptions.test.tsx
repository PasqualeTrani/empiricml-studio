import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useFilterOptions } from './useFilterOptions';
import { newItem, newPage, type Definition } from './types';

const item = {
  ...newItem('filter', 'enabled'),
  filter: { column: 'x', op: 'in' as const },
};
const definition: Definition = {
  version: 1,
  datasetIds: ['enabled'],
  pages: [{ ...newPage(), items: [item] }],
  formulas: [],
  filters: [],
};
const context = {
  dashboardId: 'dashboard',
  definition,
  pageId: definition.pages[0].id,
  versions: { enabled: 'snapshot', extra: 'other' },
  sources: [],
  byItem: {},
  onChange: vi.fn(),
};
afterEach(() => vi.unstubAllGlobals());
it('requests only enabled snapshots in a project with additional datasets', async () => {
  const fetch = vi
    .fn()
    .mockImplementation(() =>
      Promise.resolve(new Response('{"values":[1],"hasMore":false}')),
    );
  vi.stubGlobal('fetch', fetch);
  renderHook(() => useFilterOptions(item, context, ''));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  expect(JSON.parse(fetch.mock.calls[0][1].body).versions).toEqual({
    enabled: 'snapshot',
  });
});
it('waits for enabled versions, ignores unrelated updates and requests explicit snapshot changes', async () => {
  const fetch = vi
    .fn()
    .mockImplementation(() =>
      Promise.resolve(new Response('{"values":[1],"hasMore":false}')),
    );
  vi.stubGlobal('fetch', fetch);
  const hook = renderHook(
    ({ versions }) => useFilterOptions(item, { ...context, versions }, ''),
    {
      initialProps: { versions: { extra: 'other' } as Record<string, string> },
    },
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(fetch).not.toHaveBeenCalled();
  hook.rerender({ versions: context.versions });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  hook.rerender({ versions: { ...context.versions, extra: 'new-extra' } });
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(fetch).toHaveBeenCalledTimes(1);
  hook.rerender({ versions: { ...context.versions, enabled: 'refreshed' } });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetch.mock.calls[1][1].body).versions).toEqual({
    enabled: 'refreshed',
  });
});

it('keeps typed multiselections when switching displays and paginates beyond one hundred choices', async () => {
  const { fireEvent, render, screen } = await import('@testing-library/react');
  const { FilterControl } = await import('./FilterControl');
  const { useState } = await import('react');
  const values = [
    null,
    false,
    0,
    ...Array.from({ length: 97 }, (_, i) => `value-${i}`),
  ];
  const fetch = vi.fn().mockImplementation((_url, options) =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          values: JSON.parse(options.body).offset ? ['last'] : values,
          hasMore: !JSON.parse(options.body).offset,
        }),
      ),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const changes = vi.fn();
  function Probe({ display }: { display: 'dropdown' | 'buttons' }) {
    const [byItem, setByItem] = useState({});
    return (
      <FilterControl
        item={{ ...item, filter: { ...item.filter, display } }}
        type="String"
        context={{
          ...context,
          byItem,
          onChange: (id, filter) => {
            changes(filter);
            setByItem(filter ? { [id]: filter } : {});
          },
        }}
      />
    );
  }
  const view = render(<Probe display="dropdown" />);
  fireEvent.click(screen.getByRole('button', { name: 'Valori: Filtro' }));
  await waitFor(() =>
    expect(screen.getAllByRole('checkbox')).toHaveLength(100),
  );
  fireEvent.click(screen.getByLabelText('(Mancante)'));
  fireEvent.click(screen.getByLabelText('false'));
  fireEvent.click(screen.getByLabelText('0'));
  expect(changes.mock.lastCall?.[0]).toEqual({
    column: 'x',
    op: 'in',
    datasetId: 'enabled',
    values: [null, false, 0],
  });
  view.rerender(<Probe display="buttons" />);
  expect(
    screen.getByRole('button', { name: 'false', pressed: true }),
  ).toBeTruthy();
  await waitFor(() =>
    expect(
      (
        screen.getByRole('button', {
          name: 'Altri valori',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Altri valori' }));
  await screen.findByText('last');
  fireEvent.click(screen.getByRole('button', { name: 'last' }));
  fireEvent.click(screen.getByRole('button', { name: 'false' }));
  expect(changes.mock.lastCall?.[0].values).toEqual([null, 0, 'last']);
  fireEvent.click(screen.getByRole('button', { name: 'Azzera filtro (3)' }));
  expect(changes.mock.lastCall?.[0]).toBeNull();
}, 15000);
