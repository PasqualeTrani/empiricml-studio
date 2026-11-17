import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api';
import { chartOptions, clickSelection } from './chartOptions';
import { DashboardAutosave } from './autosave';
import { CreateDashboard, DashboardCollection } from './Collection';
import { copyPage, datasetUses, fits, place, queryDefinition } from './model';
import { newItem, newPage, type Dashboard } from './types';
import { useQueries } from './useQueries';

const fixture = (): Dashboard => ({
  id: 'dashboard',
  title: 'Metrics',
  projectId: 'project',
  revision: 1,
  createdAt: '',
  updatedAt: '',
  publishedAt: null,
  published: null,
  draft: {
    version: 1,
    datasetIds: ['dataset'],
    pages: [newPage()],
    filters: [],
    formulas: [],
  },
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('serializes autosave and preserves edits made while a write is pending', async () => {
  const initial = fixture();
  let resolve!: (value: Dashboard) => void;
  const writer = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Dashboard>((r) => {
          resolve = r;
        }),
    )
    .mockImplementation(async (value: Dashboard, revision: number) => ({
      ...value,
      revision: revision + 1,
    }));
  const save = new DashboardAutosave(initial, writer);
  save.edit({ ...initial, title: 'First' });
  const pending = save.flush();
  save.edit({ ...save.state.value, title: 'Second' });
  expect(save.flush()).toBe(pending);
  resolve({ ...initial, title: 'First', revision: 2 });
  expect(await pending).toBe(true);
  expect(writer.mock.calls.map((call) => call[0].title)).toEqual([
    'First',
    'Second',
  ]);
  expect(save.state.value.title).toBe('Second');
  expect(save.state.value.revision).toBe(3);
});

it('replays the same mutation after a lost response before saving a later edit', async () => {
  const initial = fixture();
  const writer = vi
    .fn()
    .mockRejectedValueOnce(new Error('Lost response'))
    .mockImplementation(async (value: Dashboard, revision: number) => ({
      ...value,
      revision: revision + 1,
    }));
  const save = new DashboardAutosave(initial, writer);
  save.edit({ ...initial, title: 'Changed' });
  expect(await save.flush()).toBe(false);
  save.edit(initial);
  expect(save.needsProtection).toBe(true);
  expect(await save.flush()).toBe(true);
  expect(writer.mock.calls[0][2]).toBe(writer.mock.calls[1][2]);
  expect(writer.mock.calls[2][0].title).toBe('Metrics');
});

it('stops on conflicts and debounces edits by 600 ms', async () => {
  vi.useFakeTimers();
  const writer = vi.fn().mockRejectedValue(new ApiError('Conflict', 409));
  const initial = fixture(),
    save = new DashboardAutosave(initial, writer);
  save.edit({ ...initial, title: 'Local' });
  await vi.advanceTimersByTimeAsync(599);
  expect(writer).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(save.state.status).toBe('conflict');
  expect(save.state.value.title).toBe('Local');
  expect(await save.flush()).toBe(false);
  expect(writer).toHaveBeenCalledTimes(1);
});

describe('page model', () => {
  it('places items without overlap, bounds fixed pages and copies identities', () => {
    const page = newPage();
    const first = newItem('bar', 'dataset');
    page.items.push(first);
    const second = place(page, newItem('table', 'dataset'))!;
    expect(second.layout.x).toBe(8);
    expect(fits(page, { ...second, layout: { ...second.layout, x: 23 } })).toBe(
      false,
    );
    expect(fits(page, { ...second, layout: { ...second.layout, y: 40 } })).toBe(
      false,
    );
    expect(
      fits(
        { ...page, scroll: true },
        { ...second, layout: { ...second.layout, y: 40 } },
      ),
    ).toBe(true);
    const copied = copyPage(page);
    expect(copied.id).not.toBe(page.id);
    expect(copied.items[0].id).not.toBe(first.id);
  });
  it('excludes layout, style and inactive pages from query identity', () => {
    const definition = fixture().draft;
    const page = definition.pages[0];
    page.items.push(newItem('bar', 'dataset'));
    const before = JSON.stringify(queryDefinition(definition, page.id));
    page.items[0].layout.x = 10;
    page.items[0].color = '#ffffff';
    page.width = 1600;
    definition.pages.push(newPage());
    expect(JSON.stringify(queryDefinition(definition, page.id))).toBe(before);
    expect(datasetUses(definition, 'dataset')).toHaveLength(1);
  });
});

it('distinguishes a loading dashboard collection from an empty one', () => {
  const view = render(
    <DashboardCollection items={[]} loading onDelete={vi.fn()} />,
  );
  expect(screen.getByRole('status').textContent).toContain('Caricamento');
  expect(screen.queryByText('Nessuna risorsa in questa raccolta.')).toBeNull();
  view.rerender(<DashboardCollection items={[]} onDelete={vi.fn()} />);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText('Nessuna risorsa in questa raccolta.')).toBeTruthy();
});

it('creates only with a title and selected versioned dataset', async () => {
  const opened = vi.fn();
  const initial = fixture();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [
        {
          id: 'dataset',
          name: 'Measurements',
          rows: 0,
          columns: [],
          versionId: 'version',
        },
      ],
    })
    .mockResolvedValueOnce({ ok: true, json: async () => initial });
  vi.stubGlobal('fetch', fetcher);
  render(
    <CreateDashboard projectId="project" onOpen={opened} onClose={() => {}} />,
  );
  const create = screen.getByRole('button', { name: 'Crea dashboard' });
  expect((create as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Titolo'), {
    target: { value: 'Overview' },
  });
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(create);
  await waitFor(() => expect(opened).toHaveBeenCalledWith(initial));
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({
    title: 'Overview',
    description: '',
    datasetIds: ['dataset'],
  });
});

it('shows collection titles and loads full detail only when opened', async () => {
  const initial = fixture();
  const opened = vi.fn();
  const removed = vi.fn();
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => initial });
  vi.stubGlobal('fetch', fetcher);
  render(
    <DashboardCollection
      items={[{ ...initial, datasetIds: ['dataset'], pageCount: 1 }]}
      onOpen={opened}
      onDelete={removed}
    />,
  );
  fireEvent.contextMenu(screen.getByRole('row', { name: 'Metrics' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Elimina' }));
  expect(removed).toHaveBeenCalledOnce();
  expect(fetcher).not.toHaveBeenCalled();
  expect(screen.getByText('Non disponibile')).toBeTruthy();
  fireEvent.click(screen.getByRole('row', { name: 'Metrics' }));
  await waitFor(() => expect(opened).toHaveBeenCalledWith(initial));
});

it('cancels obsolete queries and never sends requests for geometry edits', async () => {
  vi.useFakeTimers();
  const initial = fixture();
  const page = initial.draft.pages[0];
  page.items.push(newItem('bar', 'dataset'));
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal('fetch', fetcher);
  function Probe({ value }: { value: Dashboard }) {
    useQueries({
      id: value.id,
      definition: value.draft,
      pageId: page.id,
      versions: { dataset: 'version' },
      selections: [],
      filters: [],
    });
    return null;
  }
  const view = render(<Probe value={initial} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const changed = structuredClone(initial);
  changed.draft.pages[0].items[0].layout.x = 8;
  view.rerender(<Probe value={changed} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  changed.draft.pages[0].items[0].query.dimensions = ['category'];
  view.rerender(<Probe value={structuredClone(changed)} />);
  expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('keeps missing categories distinct from literal labels and selects the exact row', () => {
  const item = newItem('bar', 'dataset');
  item.query.dimensions = ['category'];
  const rows = [
    { category: null, 'value:0': 2 },
    { category: '(mancante)', 'value:0': 5 },
  ];
  const options = chartOptions(item, { rows });
  const series = options.series as {
    data: { value: number; source: (typeof rows)[number] }[];
  }[];
  expect(series[0].data.map((point) => point.value)).toEqual([2, 5]);
  const selected = clickSelection(
    item,
    { rows: [series[0].data[1].source] },
    0,
    '(mancante)',
  );
  expect(selected[0].filter.values).toEqual(['(mancante)']);
  item.kind = 'correlation';
  expect(clickSelection(item, { rows }, 0, '')).toEqual([]);
});

it('keeps histogram bin boundaries half-open except for the final bin', () => {
  const item = newItem('histogram', 'dataset');
  item.query.x = 'value';
  expect(
    clickSelection(
      item,
      { rows: [{ lower: 0, upper: 5, last: false }] },
      0,
      '',
    )[0].filter.upperInclusive,
  ).toBe(false);
  expect(
    clickSelection(
      item,
      { rows: [{ lower: 5, upper: 10, last: true }] },
      0,
      '',
    )[0].filter.upperInclusive,
  ).toBe(true);
});

it('saves corrected local changes after a rejected invalid draft', async () => {
  const initial = fixture();
  const writer = vi
    .fn()
    .mockRejectedValueOnce(new ApiError('Invalid title', 422))
    .mockImplementation(async (value: Dashboard, revision: number) => ({
      ...value,
      revision: revision + 1,
    }));
  const save = new DashboardAutosave(initial, writer);
  save.edit({ ...initial, title: '' });
  expect(await save.flush()).toBe(false);
  save.edit({ ...initial, title: 'Corrected' });
  expect(await save.flush()).toBe(true);
  expect(writer.mock.calls).toHaveLength(2);
  expect(writer.mock.calls[1][0].title).toBe('Corrected');
});
