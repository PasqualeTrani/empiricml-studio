import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { AnalysisJob } from '../types/empiric';

export function useAnalysisSubmission(
  path: string,
  onStarted: (job: AnalysisJob) => void,
) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), [path]);
  const submit = async (body: { experimentId: string; nIters?: number }) => {
    const request = new AbortController();
    controller.current?.abort();
    controller.current = request;
    setBusy(true);
    setError('');
    try {
      const job = await api<AnalysisJob>(path, {
        method: 'POST',
        signal: request.signal,
        body: JSON.stringify(body),
      });
      if (!request.signal.aborted) onStarted(job);
    } catch (failure) {
      if (!request.signal.aborted) setError(String(failure));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  };
  return { submit, busy, error };
}
