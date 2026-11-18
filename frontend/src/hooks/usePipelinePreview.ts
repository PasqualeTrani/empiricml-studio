import { useEffect, useState } from 'react';
import { api } from '../api';
import { Configuration, Preview } from '../types/empiric';
import {
  PreviewSnapshot,
  previewConfiguration,
  visiblePreview,
  retainSnapshot,
  isPreviewReady,
} from './previewSchema';

export async function waitForJob(
  id: string,
  signal: AbortSignal,
): Promise<Preview> {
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
  config: Pick<
    Configuration,
    'steps' | 'features' | 'earlyStopping' | 'validationFraction'
  >,
  enabled: boolean,
) {
  const requestKey = JSON.stringify({
    steps: config.steps,
    earlyStopping: config.earlyStopping,
    validationFraction: config.earlyStopping ? config.validationFraction : 0.2,
  });
  const [snapshot, setSnapshot] = useState<PreviewSnapshot | null>(null);
  const [state, setState] = useState({ key: '', status: '' });
  useEffect(() => {
    if (!enabled) return;
    setSnapshot((previous) =>
      retainSnapshot(previous, { key: requestKey, labId }),
    );
    const controller = new AbortController();
    setState({ key: requestKey, status: 'Caricamento schema…' });
    const timer = setTimeout(() => {
      const request = { ...previewConfiguration, ...JSON.parse(requestKey) };
      requestPreview(labId, request, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setSnapshot({ key: requestKey, labId, result, complete: true });
          setState({
            key: requestKey,
            status: result.blockedStep?.message || 'Anteprima pronta',
          });
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setState({
              key: requestKey,
              status: String(error),
            });
        });
    }, 700);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [requestKey, enabled, labId]);
  const preview = visiblePreview(snapshot, {
    key: requestKey,
    labId,
    features: config.features,
  });
  return {
    preview,
    previewStatus:
      state.key === requestKey ? state.status : 'Caricamento schema…',
    previewReady: isPreviewReady(snapshot, requestKey, labId),
  };
}
