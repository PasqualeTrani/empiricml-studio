import { useEffect, useState, useSyncExternalStore } from 'react';
import { Autosave } from './autosave';
import type { NavigationDetail } from './navigation';
import type { Resource } from './types';

export function useAutosave(initial: Resource) {
  const [store] = useState(() => new Autosave(initial));
  const state = useSyncExternalStore(store.subscribe, store.snapshot);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (store.needsProtection) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const navigate = (event: Event) => {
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
  }, [store]);
  return {
    ...state,
    edit: (value: Resource) => store.edit(value),
    flush: store.flush,
  };
}
