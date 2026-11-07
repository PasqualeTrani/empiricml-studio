import { useRef, useState, useSyncExternalStore } from 'react';
import { api, ApiError } from '../api';
import { DashboardAutosave } from './autosave';
import { useDraftHistory, useSaveGuard } from './useDraft';
import { useSources } from './useSources';
import type { Dashboard } from './types';

export function useDashboard(initial: Dashboard) {
  const [store] = useState(() => new DashboardAutosave(initial));
  const state = useSyncExternalStore(store.subscribe, store.snapshot);
  const [editing, setEditing] = useState(!initial.published);
  const publication = usePublication(store, () => setEditing(false));
  const definition = editing ? state.value.draft : state.value.published!;
  const data = useSources(initial.projectId, definition);
  const history = useDraftHistory(store, editing && !publication.locked);
  useSaveGuard(store, publication.locked);
  return {
    ...state,
    store,
    editing,
    setEditing,
    definition,
    ...data,
    ...history,
    ...publication,
  };
}

function usePublication(store: DashboardAutosave, onPublished: () => void) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef<{ revision: number; mutationId: string } | null>(null);
  async function publish() {
    setBusy(true);
    setError('');
    try {
      if (!(await store.flush())) return;
      pending.current ??= {
        revision: store.state.value.revision,
        mutationId: crypto.randomUUID(),
      };
      const value = await api<Dashboard>(
        `/dashboards/${store.state.value.id}/publish`,
        { method: 'POST', body: JSON.stringify(pending.current) },
      );
      pending.current = null;
      setUncertain(false);
      store.accept(value);
      onPublished();
    } catch (failure) {
      const unknown = !(failure instanceof ApiError);
      setUncertain(unknown);
      if (!unknown) pending.current = null;
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return { publish, busy, locked: busy || uncertain, error, setError };
}
