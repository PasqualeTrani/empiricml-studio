import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { awaitJob, type JobResult } from '../etl/awaitJob';
import type { ChartAsset } from './chartTypes';

export function useChartGeneration(
  notebookId: string,
  signature: string,
  initial: ChartAsset | undefined,
  setError: (message: string) => void,
) {
  const current = useRef(signature);
  current.current = signature;
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    signature: string;
    asset: ChartAsset;
  } | null>(initial ? { signature, asset: initial } : null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    request.current?.abort();
    setBusy(false);
  }, [signature]);
  const generated = result?.signature === signature ? result.asset : null;
  async function generate() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const job = await api<JobResult<{ snapshotId: string }>>(
        `/diagrams/${notebookId}/charts`,
        {
          method: 'POST',
          body: signature,
          signal: controller.signal,
        },
      );
      const { snapshotId } = await awaitJob(job, controller.signal);
      const asset = await api<ChartAsset>(
        `/diagrams/${notebookId}/charts/${snapshotId}`,
        { signal: controller.signal },
      );
      if (!controller.signal.aborted && current.current === signature)
        setResult({ signature, asset });
    } catch (failure) {
      if (!controller.signal.aborted) setError(String(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return { busy, generated, result, generate };
}
