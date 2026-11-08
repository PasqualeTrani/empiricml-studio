import { useState, type KeyboardEvent } from 'react';
import { api } from '../api';
import { place } from './model';
import { openForEditing, useDashboard } from './useDashboard';
import {
  newItem,
  type Dashboard,
  type Definition,
  type Filter,
  type Item,
  type Kind,
  type Page,
  type Query,
  type Selection,
} from './types';
export type DashboardState = ReturnType<typeof useDashboard>;

export function useExploration(definition: Definition) {
  const [pageId, setPage] = useState(definition.pages[0].id);
  const [selectedId, select] = useState('');
  const [selections, setSelections] = useState<Selection[]>([]);
  const [filterStates, setFilterStates] = useState<
    Record<string, Record<string, Filter>>
  >({});
  const [overrides, setOverrides] = useState<Record<string, Query>>({});
  const [detailId, setDetail] = useState('');
  const page =
    definition.pages.find((p) => p.id === pageId) || definition.pages[0];
  const pageFilters = filterStates[page.id] || {};
  const filters = page.items.flatMap((item) => {
    const value = pageFilters[item.id];
    return item.kind === 'filter' &&
      value &&
      value.datasetId === item.datasetId &&
      value.column === item.filter?.column &&
      value.op === item.filter?.op
      ? [value]
      : [];
  });
  function setItemFilter(id: string, value: Filter | null) {
    setFilterStates((current) => {
      const next = { ...current[page.id] };
      if (value) next[id] = value;
      else delete next[id];
      return { ...current, [page.id]: next };
    });
  }
  const selected = page.items.find((item) => item.id === selectedId);
  const switchPage = (id: string) => {
    setPage(id);
    select('');
    setSelections([]);
    setDetail('');
  };
  const reset = () => {
    setSelections([]);
    setFilterStates({});
    setOverrides({});
  };
  const selection = (id: string, next: Selection[]) =>
    setSelections((current) => [
      ...current.filter((s) => s.sourceId !== id),
      ...next,
    ]);
  return {
    page,
    selected,
    selectedId,
    select,
    selections,
    setSelections,
    filters,
    pageFilters,
    setItemFilter,
    overrides,
    setOverrides,
    detailId,
    setDetail,
    switchPage,
    reset,
    selection,
  };
}
export type Exploration = ReturnType<typeof useExploration>;
export function displayedDefinition(
  state: DashboardState,
  exploration: Exploration,
) {
  if (state.editing) return state.definition;
  return {
    ...state.definition,
    pages: state.definition.pages.map((page) => ({
      ...page,
      items: page.items.map((item) => ({
        ...item,
        query: exploration.overrides[item.id] || item.query,
      })),
    })),
  };
}
export function usePageEditing(
  state: DashboardState,
  exploration: Exploration,
) {
  const { definition, change, editing } = state;
  const { page, selected, select, setOverrides } = exploration;
  const changePage = (next: Page) =>
    change({
      ...definition,
      pages: definition.pages.map((p) => (p.id === next.id ? next : p)),
    });
  function itemChange(item: Item) {
    if (editing)
      changePage({
        ...page,
        items: replaceItem(page.items, item),
      });
    else setOverrides((current) => ({ ...current, [item.id]: item.query }));
  }
  function add(kind: Kind, source?: Item) {
    const item = itemCandidate(kind, definition.datasetIds[0], source);
    const added = place(page, item);
    if (!added) {
      state.setError(
        'Spazio esaurito: aggiungi una pagina o abilita lo scorrimento verticale.',
      );
      return;
    }
    changePage({ ...page, items: [...page.items, added] });
    select(added.id);
  }
  function remove(id = selected?.id) {
    if (!id) return;
    changePage({
      ...page,
      items: page.items.filter((i) => i.id !== id),
    });
    select('');
  }
  const duplicateItem = (id = selected?.id) => {
    const source = page.items.find((item) => item.id === id);
    if (source) add(source.kind, source);
  };
  return { changePage, itemChange, add, remove, duplicateItem };
}
export type PageEditing = ReturnType<typeof usePageEditing>;
export function handleWorkspaceKey(
  event: KeyboardEvent,
  state: DashboardState,
  actions: PageEditing,
) {
  const target = event.target as HTMLElement;
  if (
    !state.editing ||
    state.locked ||
    target.closest(
      'input, textarea, select, [contenteditable="true"], [role="dialog"]',
    )
  )
    return;
  const control = event.ctrlKey || event.metaKey;
  const command = control ? `control:${event.key.toLowerCase()}` : event.key;
  const commands: Record<string, () => void> = {
    'control:z': () => state.undo(event.shiftKey),
    'control:d': () => actions.duplicateItem(),
    Delete: () => actions.remove(),
  };
  if (commands[command]) {
    event.preventDefault();
    commands[command]();
  }
}
export async function duplicateDashboard(
  state: DashboardState,
  onOpen: (value: Dashboard) => void,
) {
  if (state.status !== 'conflict' && !(await state.store.flush())) return;
  try {
    const copy = await api<Dashboard>(`/dashboards/${state.value.id}/copies`, {
      method: 'POST',
      body: JSON.stringify({
        title: `${state.value.title} — copia`,
        definition: state.definition,
      }),
    });
    onOpen(openForEditing(copy));
  } catch (error) {
    state.setError(String(error));
  }
}

function itemCandidate(kind: Kind, datasetId: string, source?: Item) {
  return source
    ? { ...structuredClone(source), id: crypto.randomUUID() }
    : newItem(kind, datasetId);
}
function replaceItem(items: Item[], next: Item) {
  return items.map((item) => (item.id === next.id ? next : item));
}
