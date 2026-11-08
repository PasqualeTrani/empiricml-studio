import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Tile } from './Tile';
import { ContextMenu } from './ContextMenu';
import { FilterContext, FilterItem } from './FilterItem';
import { useExploration } from './useWorkspace';
import { openForEditing, useDashboard } from './useDashboard';
import {
  newItem,
  newPage,
  type Dashboard,
  type Definition,
  type Filter,
} from './types';
import { CatalogBar } from './WorkspaceToolbar';

const definition = (): Definition => ({
  version: 1,
  datasetIds: ['dataset'],
  pages: [newPage(), newPage()],
  formulas: [],
  filters: [],
});
const dashboard = (): Dashboard => ({
  id: 'dashboard',
  projectId: 'project',
  title: 'Dashboard',
  revision: 1,
  createdAt: '',
  updatedAt: '',
  publishedAt: null,
  published: null,
  draft: definition(),
});
afterEach(() => {
  vi.unstubAllGlobals();
});
it('shows legacy text without writing and converts only the first edit, preserving whitespace', () => {
  const item = {
    ...newItem('text', ''),
    textFormat: undefined,
    markdown: '**Old** text',
  };
  const change = vi.fn();
  const props = {
    item,
    dashboardId: 'd',
    editing: true,
    onChange: change,
    onSelect: vi.fn(),
  };
  const view = render(<Tile {...props} />);
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
    'Old text',
  );
  expect(change).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('Aggiungi blocco')).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: '  New\n\ntext  ' },
  });
  const next = change.mock.calls[0][0];
  expect(next.textFormat).toBe('plain');
  expect(next.markdown).toBe('  New\n\ntext  ');
  view.rerender(<Tile {...props} item={next} editing={false} />);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(view.container.textContent).toBe(next.markdown);
});
it('opens saved drafts locked regardless of publication and new entries editable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('[]')));
  const initial = dashboard();
  initial.published = { ...definition(), datasetIds: ['obsolete'] };
  const reopened = renderHook(() => useDashboard(initial));
  expect(reopened.result.current.editing).toBe(false);
  expect(reopened.result.current.definition).toBe(initial.draft);
  reopened.unmount();
  const created = renderHook(() => useDashboard(openForEditing(initial)));
  expect(created.result.current.editing).toBe(true);
  await act(() => created.result.current.toggleEditing());
  expect(created.result.current.editing).toBe(false);
});
it('keeps lock pending until a save completes and keeps editing after failures', async () => {
  let resolve!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, options?: RequestInit) =>
      options?.method === 'PUT'
        ? new Promise<Response>((r) => {
            resolve = r;
          })
        : Promise.resolve(new Response('[]')),
    ),
  );
  const initial = openForEditing(dashboard());
  const hook = renderHook(() => useDashboard(initial));
  act(() => hook.result.current.store.edit({ ...initial, title: 'Updated' }));
  let pending!: Promise<void>;
  act(() => {
    pending = hook.result.current.toggleEditing();
  });
  expect(hook.result.current.locked).toBe(true);
  expect(hook.result.current.editing).toBe(true);
  await act(async () => {
    resolve(new Response('{"detail":"Unavailable"}', { status: 503 }));
    await pending;
  });
  expect(hook.result.current.editing).toBe(true);
  expect(hook.result.current.locked).toBe(false);
  expect(hook.result.current.value.title).toBe('Updated');
});
it('isolates temporary filters by page and element and clears individual filters', () => {
  const def = definition();
  const item = newItem('filter', 'dataset');
  item.filter = { column: 'category', op: 'in' };
  def.pages[0].items = [item];
  const hook = renderHook(() => useExploration(def));
  const value: Filter = {
    datasetId: 'dataset',
    column: 'category',
    op: 'in',
    values: ['a'],
  };
  act(() => hook.result.current.setItemFilter(item.id, value));
  expect(hook.result.current.filters).toEqual([value]);
  act(() => hook.result.current.switchPage(def.pages[1].id));
  expect(hook.result.current.filters).toEqual([]);
  act(() => hook.result.current.switchPage(def.pages[0].id));
  expect(hook.result.current.filters).toEqual([value]);
  act(() => hook.result.current.setItemFilter(item.id, null));
  expect(hook.result.current.filters).toEqual([]);
});
it('supports keyboard context menus and returns focus on Escape', () => {
  const anchor = document.createElement('button');
  document.body.append(anchor);
  const close = vi.fn();
  const remove = vi.fn();
  const view = render(
    <ContextMenu
      position={{ x: 30, y: 40, anchor }}
      onClose={close}
      actions={[
        { label: 'Duplica elemento', run: vi.fn() },
        { label: 'Elimina elemento', run: remove },
      ]}
    />,
  );
  expect(document.activeElement).toBe(
    screen.getByRole('menuitem', { name: 'Duplica elemento' }),
  );
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(
    screen.getByRole('menuitem', { name: 'Elimina elemento' }),
  );
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(close).toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  view.unmount();
  expect(document.activeElement).toBe(anchor);
  anchor.remove();
});
it('offers exactly thirteen SVG creation buttons', () => {
  const add = vi.fn();
  render(
    <CatalogBar
      state={{ editing: true, locked: false } as never}
      actions={{ add } as never}
    />,
  );
  expect(screen.getAllByRole('button')).toHaveLength(13);
  for (const button of screen.getAllByRole('button'))
    expect(button.querySelector('img')?.getAttribute('src')).toMatch(
      /\.svg|image\/svg\+xml/,
    );
  fireEvent.click(screen.getByRole('button', { name: 'Filtro' }));
  expect(add).toHaveBeenCalledExactlyOnceWith('filter');
});
it('keeps typed null, boolean and string category choices distinct and ignores obsolete responses', async () => {
  const responses: ((response: Response) => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => responses.push(resolve))),
  );
  const item = {
    ...newItem('filter', 'dataset'),
    filter: { column: 'category', op: 'in' as const },
  };
  const def = definition();
  def.pages[0].items = [item];
  const change = vi.fn();
  render(
    <FilterContext.Provider
      value={{
        dashboardId: 'd',
        definition: def,
        pageId: def.pages[0].id,
        versions: { dataset: 'v' },
        sources: [
          {
            id: 'dataset',
            name: 'Data',
            versionId: 'v',
            rows: 4,
            columns: [{ name: 'category', type: 'String' }],
          },
        ],
        byItem: {},
        onChange: change,
      }}
    >
      <FilterItem item={item} />
    </FilterContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Valori: Filtro' }));
  await waitFor(() => expect(responses).toHaveLength(1));
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'null' },
  });
  await waitFor(() => expect(responses).toHaveLength(2));
  await act(async () =>
    responses[1](
      new Response(
        JSON.stringify({ values: [null, 'null', false], hasMore: true }),
      ),
    ),
  );
  fireEvent.click(screen.getByLabelText('(Mancante)'));
  expect(change.mock.calls[0][1].values).toEqual([null]);
  fireEvent.click(screen.getByLabelText('null'));
  expect(change.mock.calls[1][1].values).toEqual(['null']);
  await act(async () =>
    responses[0](
      new Response(JSON.stringify({ values: ['obsolete'], hasMore: false })),
    ),
  );
  expect(screen.queryByText('obsolete')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Altri valori' }));
  await waitFor(() => expect(responses).toHaveLength(3));
  await act(async () =>
    responses[2](
      new Response(JSON.stringify({ detail: 'Unavailable' }), { status: 503 }),
    ),
  );
  expect(screen.getByRole('alert').textContent).toContain('Unavailable');
  expect(
    (screen.getByRole('button', { name: 'Altri valori' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
  await waitFor(() => expect(responses).toHaveLength(4));
  await act(async () =>
    responses[3](
      new Response(JSON.stringify({ values: ['next'], hasMore: false })),
    ),
  );
  expect(screen.getByLabelText('next')).toBeTruthy();
  expect(screen.getByLabelText('(Mancante)')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('renders an unconfigured filter inside the dashboard canvas', async () => {
  const { DashboardPage } = await import('./DashboardPage');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() => Promise.resolve(new Response('[]'))),
  );
  const initial = openForEditing(dashboard());
  render(
    <DashboardPage initial={initial} onClose={vi.fn()} onOpen={vi.fn()} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Filtro' }));
  expect(screen.getByLabelText('Colonna filtro')).toBeTruthy();
  expect(
    screen.getByText('Configura dataset e colonna del filtro.'),
  ).toBeTruthy();
});

it('previews a gesture without saving, cancels on Escape, and commits one complete reorder', async () => {
  const { useCanvasInteraction } = await import('./useCanvasInteraction');
  const page = newPage();
  page.items = [0, 10, 20].map((y, index) => ({
    ...newItem('text', ''),
    id: String(index),
    layout: { x: 0, y, w: 8, h: 10 },
  }));
  const element = document.createElement('div');
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 640,
    height: 360,
  } as DOMRect);
  const change = vi.fn();
  const hook = renderHook(() =>
    useCanvasInteraction(page, { current: element }, change, vi.fn()),
  );
  const args = () => {
    const layout = page.items.map((item) => ({ ...item.layout, i: item.id }));
    layout[0].y = 15;
    return [
      layout,
      layout[0],
      layout[0],
      { ...layout[0] },
      new MouseEvent('mousemove', { clientX: 20, clientY: 160 }),
      element,
    ] as const;
  };
  act(() => hook.result.current.start(...args()));
  act(() => hook.result.current.propose(...args()));
  expect(hook.result.current.preview?.items.map((i) => i.layout.y)).toEqual([
    10, 0, 20,
  ]);
  expect(change).not.toHaveBeenCalled();
  act(() =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    ),
  );
  act(() => hook.result.current.stop(...args()));
  expect(change).not.toHaveBeenCalled();
  act(() => hook.result.current.start(...args()));
  act(() => hook.result.current.stop(...args()));
  expect(change).toHaveBeenCalledTimes(1);
  expect(
    change.mock.calls[0][0].items.map(
      (i: { layout: { y: number } }) => i.layout.y,
    ),
  ).toEqual([10, 0, 20]);
  expect(page.items.map((i) => i.layout.y)).toEqual([0, 10, 20]);
});

it('supports date and numeric bounds and opt-in missing values without an implicit filter', async () => {
  const { FilterControl } = await import('./FilterControl');
  const initial = newItem('filter', 'dataset');
  const def = definition();
  const change = vi.fn();
  const context = {
    dashboardId: 'd',
    definition: def,
    pageId: def.pages[0].id,
    versions: {},
    sources: [],
    byItem: {},
    onChange: change,
  };
  const date = { ...initial, filter: { column: 'day', op: 'range' as const } };
  const view = render(
    <FilterControl item={date} type="Date" context={context} />,
  );
  expect(change).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Minimo: Filtro'), {
    target: { value: '2026-01-01' },
  });
  expect(change.mock.calls[0][1].values).toEqual(['2026-01-01', null]);
  view.rerender(
    <FilterControl
      item={{ ...date, filter: { column: 'x', op: 'range' } }}
      type="Float64"
      context={context}
    />,
  );
  fireEvent.change(screen.getByLabelText('Massimo: Filtro'), {
    target: { value: '12.5' },
  });
  expect(change.mock.calls[1][1].values).toEqual([null, 12.5]);
  view.rerender(
    <FilterControl
      item={{ ...date, filter: { column: 'x', op: 'missing' } }}
      type="Float64"
      context={context}
    />,
  );
  fireEvent.click(screen.getByRole('checkbox'));
  expect(change.mock.calls[2][1]).toMatchObject({ op: 'missing', values: [] });
});
