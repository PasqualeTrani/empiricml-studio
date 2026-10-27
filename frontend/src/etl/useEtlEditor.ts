import { useEffect, useState } from 'react';
import { api, post } from '../api';
import { formatEtlError, withResolvedOutput } from './etlGraphHelpers';
import type { Etl, EtlJob } from './types';
import { useEtlPreview } from './useEtlPreview';

export function etlPayload(etl: Etl) {
  return {
    name: etl.name,
    description: etl.description,
    definition: withResolvedOutput(etl.definition),
  };
}
export function useEtlEditor(initial: Etl, versions = '') {
  const [etl, setEtlState] = useState<Etl>(() => ({
    ...initial,
    definition: withResolvedOutput(initial.definition),
  }));
  const setEtl = (next: Etl) =>
    setEtlState({
      ...next,
      definition: withResolvedOutput(next.definition),
    });
  const signature = JSON.stringify(etlPayload(etl));
  const preview = useEtlPreview(etl.id, etl.definition, versions);
  const [saved, setSaved] = useState(signature);
  const [rawError, setError] = useState('');
  const error = formatEtlError(rawError, etl.definition.nodes);
  const [busy, setBusy] = useState(false);
  const dirty = signature !== saved;
  useEtlNavigationGuard(dirty, busy);
  const runs = useEtlRuns(initial.id, setError);
  async function submit(action: 'save' | 'preview' | 'run', nodeId: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    const submitted = signature;
    try {
      if (action === 'save')
        await api(`/etls/${etl.id}`, { method: 'PUT', body: submitted });
      else if (action === 'preview') {
        if (!(await preview.submit(etlPayload(etl), nodeId))) return;
      } else {
        const job = await post<EtlJob>(`/etls/${etl.id}/runs`, {
          etl: etlPayload(etl),
          nodeId: null,
        });
        runs.append(job);
      }
      setSaved(submitted);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return {
    etl,
    setEtl,
    signature: preview.signature,
    previewLoading: preview.loading,
    previewError: formatEtlError(preview.error, etl.definition.nodes),
    dirty,
    error,
    setError,
    busy,
    preview: preview.preview,
    previewJob: preview.job,
    runs: runs.items,
    submit,
  };
}

function useEtlNavigationGuard(dirty: boolean, busy: boolean) {
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const navigate = (event: Event) => {
      if (
        busy ||
        (dirty &&
          !window.confirm(
            'Ci sono modifiche non salvate. Uscire dall’editor ETL?',
          ))
      )
        event.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('studio-before-navigate', navigate);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('studio-before-navigate', navigate);
    };
  }, [dirty, busy]);
}

function useEtlRuns(etlId: string, setError: (message: string) => void) {
  const [items, setRuns] = useState<EtlJob[]>([]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function refresh() {
      try {
        const jobs = await api<EtlJob[]>(`/etls/${etlId}/runs`, {
          signal: controller.signal,
        });
        if (active) setRuns(jobs);
      } catch (failure) {
        if (active) setError(String(failure));
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 1500);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
    };
  }, [etlId, setError]);
  return {
    items,
    append: (job: EtlJob) => setRuns((previous) => [...previous, job]),
  };
}
