import { useEffect, useRef } from 'react';
import type { NavigationDetail } from '../knowledge/navigation';
import type { DashboardAutosave } from './autosave';
import type { Definition } from './types';

export function useSaveGuard(store: DashboardAutosave, locked: boolean) {
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (store.needsProtection || locked) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const navigate = (event: Event) => {
      if (locked) {
        event.preventDefault();
        return;
      }
      const detail = (event as CustomEvent<NavigationDetail>).detail;
      if (detail?.waitUntil) detail.waitUntil(store.flush());
      else if (store.needsProtection) event.preventDefault();
    };
    window.addEventListener('beforeunload', unload);
    window.addEventListener('studio-before-navigate', navigate);
    return () => {
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('studio-before-navigate', navigate);
    };
  }, [store, locked]);
}

export function useDraftHistory(store: DashboardAutosave, editable: boolean) {
  const history = useRef<{ past: Definition[]; future: Definition[] }>({
    past: [],
    future: [],
  });
  function change(next: Definition) {
    if (
      !editable ||
      JSON.stringify(next) === JSON.stringify(store.state.value.draft)
    )
      return;
    history.current.past.push(store.state.value.draft);
    if (history.current.past.length > 100) history.current.past.shift();
    history.current.future = [];
    store.edit({ ...store.state.value, draft: next });
  }
  function undo(redo = false) {
    if (!editable) return;
    const from = redo ? history.current.future : history.current.past;
    const to = redo ? history.current.past : history.current.future;
    const next = from.pop();
    if (next) {
      to.push(store.state.value.draft);
      store.edit({ ...store.state.value, draft: next });
    }
  }
  return { change, undo };
}
