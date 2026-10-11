import { useEffect, useState } from 'react';
import { api } from '../api';

type Snapshot<T> = { path: string; data?: T; error?: string };

function pollResource<T>(path: string, receive: (value: Snapshot<T>) => void) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const poll = async () => {
    try {
      const data = await api<T>(path, { signal: controller.signal });
      if (!controller.signal.aborted) receive({ path, data });
    } catch (error) {
      if (!controller.signal.aborted) receive({ path, error: String(error) });
    } finally {
      if (!controller.signal.aborted) timer = setTimeout(poll, 2000);
    }
  };
  void poll();
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}

// One request at a time; every response belongs to its path and refresh generation.
export function useAnalysisResource<T>(path: string | null, refresh = 0) {
  const [snapshot, setSnapshot] = useState<Snapshot<T>>();
  useEffect(() => {
    if (path) return pollResource<T>(path, setSnapshot);
  }, [path, refresh]);
  return snapshot?.path === path ? snapshot : undefined;
}
