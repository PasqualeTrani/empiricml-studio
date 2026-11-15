import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Environment } from '../knowledge/ProjectEnvironment';
import type { Datascript, Run } from './types';

export function useRun(initial: Datascript, onError: (error: string) => void) {
  const [run, setRun] = useState<Run | null>(null);
  const [environment, setEnvironment] = useState<Environment | null>(null);
  const [script, setScript] = useState(initial);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function poll() {
      if (loading) return;
      loading = true;
      try {
        const { detail, env, item } = await fetchRun(
          initial,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setRun(detail);
          setEnvironment(env);
          setScript(item);
        }
      } catch (error) {
        if (!controller.signal.aborted) onError(String(error));
      } finally {
        loading = false;
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 1500);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [initial.id, initial.projectId, onError, revision]);
  return {
    run,
    environment,
    script,
    refresh: () => setRevision((value) => value + 1),
  };
}

async function fetchRun(initial: Datascript, signal: AbortSignal) {
  const options = { signal };
  const [runs, env, item] = await Promise.all([
    api<Run[]>(`/datascripts/${initial.id}/runs`, options),
    api<Environment>(
      `/projects/${initial.projectId}/python-environment`,
      options,
    ),
    api<Datascript>(`/datascripts/${initial.id}`, options),
  ]);
  const latest = runs.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const detail = latest
    ? await api<Run>(`/datascript-runs/${latest.id}`, options)
    : null;

  return { detail, env, item };
}
