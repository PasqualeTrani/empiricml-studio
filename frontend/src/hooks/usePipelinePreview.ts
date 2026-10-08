import { useEffect, useState } from 'react';
import { api } from '../api';
import { Configuration, Preview } from '../types/empiric';

async function waitForJob(id: string, signal: AbortSignal): Promise<Preview> {
  while (!signal.aborted) {
    const job = await api<{ status: string; result: Preview; error: string }>(
      `/jobs/${id}`,
      { signal },
    );
    if (job.status === 'completed') return job.result;
    if (['failed', 'interrupted'].includes(job.status))
      throw new Error(job.error);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('Anteprima annullata');
}

export async function requestPreview(
  labId: string,
  config: Configuration,
  signal: AbortSignal,
) {
  const job = await api<{ id: string }>(`/laboratories/${labId}/previews`, {
    method: 'POST',
    body: JSON.stringify({ ...config, name: config.name || 'Preview' }),
    signal,
  });
  return waitForJob(job.id, signal);
}

export function usePipelinePreview(
  labId: string,
  config: Configuration,
  enabled: boolean,
) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [status, setStatus] = useState('');
  useEffect(() => {
    setPreview(null);
    setStatus('');
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setStatus('Anteprima in coda…');
      requestPreview(labId, config, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) {
            setPreview(result);
            setStatus('Anteprima pronta');
          }
        })
        .catch((error) => {
          if (!controller.signal.aborted) setStatus(String(error));
        });
    }, 700);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [config, enabled, labId]);
  return { preview, previewStatus: status };
}
