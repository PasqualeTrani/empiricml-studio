import { useEffect, useState, useSyncExternalStore } from 'react';
import { Autosave, type Revisioned, type Writer } from './autosave';
import type { NavigationDetail } from './navigation';
import type { Resource } from './types';

export function useAutosave<T extends Revisioned = Resource>(
  initial: T,
  writer?: Writer<T>,
  serialize?: (value: T) => unknown,
) {
  const [store] = useState(() => new Autosave(initial, writer, serialize));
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
    edit: (value: T) => store.edit(value),
    flush: store.flush,
    current: () => store.snapshot().value,
  };
}
