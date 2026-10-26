import { useEffect, useState } from 'react';
import { useEtlPreview } from './useEtlPreview';
import { api, post } from '../api';
import { formatEtlError, withResolvedOutput } from './etlGraphHelpers';
import type { Etl, EtlJob } from './types';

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
  const [runs, setRuns] = useState<EtlJob[]>([]);
  const dirty = signature !== saved;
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
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function refresh() {
      try {
        const jobs = await api<EtlJob[]>(`/etls/${initial.id}/runs`, {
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
  }, [initial.id]);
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
        setRuns((previous) => [...previous, job]);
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
    runs,
    submit,
  };
}
