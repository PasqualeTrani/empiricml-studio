import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { formatEtlError, withResolvedOutput } from './etlGraphHelpers';
import type { Etl, EtlJob, EtlPreview } from './types';

export function etlPayload(etl: Etl) {
  return {
    name: etl.name,
    description: etl.description,
    definition: withResolvedOutput(etl.definition),
  };
}
export function outputFilename(name: string) {
  return `${
    name
      .normalize('NFKD')
      .replace(/[^\p{ASCII}]/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 100) || 'etl'
  }-data.parquet`;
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
  const current = useRef(signature);
  current.current = signature;
  const [saved, setSaved] = useState(signature);
  const [rawError, setError] = useState('');
  const error = formatEtlError(rawError, etl.definition.nodes);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{
    data: EtlPreview;
    signature: string;
    nodeId: string;
  } | null>(null);
  const [previewJob, setPreviewJob] = useState<{
    job: EtlJob;
    signature: string;
    nodeId: string;
  } | null>(null);
  const [runs, setRuns] = useState<EtlJob[]>([]);
  const request = useRef(0);
  useEffect(() => {
    request.current++;
    setPreview(null);
    setPreviewJob(null);
  }, [versions]);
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
  useEffect(() => {
    if (!previewJob || !['queued', 'running'].includes(previewJob.job.status))
      return;
    const sequence = request.current;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api<EtlJob>(`/jobs/${previewJob.job.id}`, {
        signal: controller.signal,
      })
        .then((job) => {
          if (controller.signal.aborted || sequence !== request.current) return;
          setPreviewJob({ ...previewJob, job });
          if (current.current !== previewJob.signature) return;
          if (job.status === 'completed')
            setPreview({
              data: job.result as EtlPreview,
              signature: previewJob.signature,
              nodeId: previewJob.nodeId,
            });
          if (job.error) setError(job.error);
        })
        .catch((failure) => {
          if (!controller.signal.aborted && sequence === request.current)
            setError(String(failure));
        });
    }, 800);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [previewJob]);
  async function submit(action: 'save' | 'preview' | 'run', nodeId: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    const submitted = signature;
    try {
      if (action === 'save')
        await api(`/etls/${etl.id}`, { method: 'PUT', body: submitted });
      else {
        const sequence = ++request.current;
        const job = await post<EtlJob>(
          `/etls/${etl.id}/${action === 'run' ? 'runs' : 'previews'}`,
          {
            etl: etlPayload(etl),
            nodeId: action === 'preview' ? nodeId : null,
          },
        );
        if (action === 'preview' && sequence === request.current)
          setPreviewJob({ job, signature: submitted, nodeId });
        if (action === 'run') setRuns((previous) => [...previous, job]);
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
    signature,
    dirty,
    error,
    setError,
    busy,
    preview,
    previewJob,
    runs,
    submit,
  };
}
