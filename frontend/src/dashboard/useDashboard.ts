import { useState, useSyncExternalStore } from 'react';
import { DashboardAutosave } from './autosave';
import { useDraftHistory, useSaveGuard } from './useDraft';
import { useSources } from './useSources';
import type { Dashboard } from './types';

// Screen entry intent is local and never enters an API payload.
const editableEntries = new WeakSet<Dashboard>();
export function openForEditing(value: Dashboard) {
  editableEntries.add(value);
  return value;
}

export function useDashboard(initial: Dashboard) {
  const [store] = useState(() => new DashboardAutosave(initial));
  const state = useSyncExternalStore(store.subscribe, store.snapshot);
  const [editing, setEditing] = useState(() => editableEntries.has(initial));
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const definition = state.value.draft;
  const data = useSources(initial.projectId, definition);
  const history = useDraftHistory(store, editing && !locked);
  useSaveGuard(store, locked);
  async function toggleEditing() {
    if (locked) return;
    if (!editing) {
      setEditing(true);
      return;
    }
    setLocked(true);
    try {
      if (await store.flush()) setEditing(false);
    } finally {
      setLocked(false);
    }
  }
  return {
    ...state,
    store,
    editing,
    definition,
    ...data,
    ...history,
    locked,
    error,
    setError,
    toggleEditing,
  };
}
