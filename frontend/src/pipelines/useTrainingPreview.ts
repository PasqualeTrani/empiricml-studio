import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Preview } from '../types/empiric';
import { previewConfiguration } from '../hooks/previewSchema';
import { waitForJob } from '../hooks/usePipelinePreview';

export function useTrainingPreview(
  projectId: string,
  key: string,
  features: string[],
) {
  const [state, setState] = useState<{
    key: string;
    result?: Preview;
    error?: string;
  }>({ key: '' });
  useEffect(() => {
    const request = JSON.parse(key);
    if (!request.datasetId || !request.target || !request.version) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void requestTrainingPreview(projectId, request, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setState({ key, result });
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setState({ key, error: String(error) });
        });
    }, 700);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, projectId]);
  return previewView(state.key === key ? state : null, features);
}

function previewView(
  current: { result?: Preview; error?: string } | null,
  features: string[],
) {
  const result = current?.result;
  const preview = result
    ? {
        ...result,
        invalidFeatures: features.filter(
          (f) => !result.columns.some((c) => c.name === f),
        ),
      }
    : null;
  return {
    preview,
    previewStatus:
      current?.error || preview?.blockedStep?.message || 'Caricamento schema…',
    previewReady: !!preview && !preview.blockedStep,
  };
}

async function requestTrainingPreview(
  projectId: string,
  request: {
    datasetId: string;
    target: string;
    problem: string;
    steps: unknown[];
  },
  signal: AbortSignal,
) {
  const job = await api<{ id: string }>(
    `/projects/${projectId}/pipeline-previews`,
    {
      method: 'POST',
      signal,
      body: JSON.stringify({
        name: 'Preview',
        projectDatasetId: request.datasetId,
        targetVariable: request.target,
        problem: request.problem,
        configuration: { ...previewConfiguration, steps: request.steps },
      }),
    },
  );
  return waitForJob(job.id, signal);
}
