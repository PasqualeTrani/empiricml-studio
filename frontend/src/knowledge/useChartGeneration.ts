import {
  useEffect,
  useRef,
  useState,
  type RefObject,
  type Dispatch,
  type SetStateAction,
} from 'react';
type Generated = { signature: string; asset: ChartAsset } | null;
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
  const request = useRef(new AbortController());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    signature: string;
    asset: ChartAsset;
  } | null>(initial ? { signature, asset: initial } : null);
  useGenerationLifecycle(signature, request, setBusy, setResult);
  const generated = result?.signature === signature ? result.asset : null;
  async function generate(useSnapshot = false) {
    request.current.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const asset = await generateAsset(
        notebookId,
        signature,
        controller.signal,
        useSnapshot ? initial?.id : undefined,
      );
      if (!controller.signal.aborted && current.current === signature)
        setResult({ signature, asset });
    } catch (failure) {
      if (!controller.signal.aborted) setError(String(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return {
    busy,
    generated,
    result,
    generate,
    invalidate: () => setResult(null),
  };
}

async function generateAsset(
  notebookId: string,
  signature: string,
  signal: AbortSignal,
  snapshotId?: string,
) {
  const route = snapshotId ? `/${snapshotId}/views` : '';
  const body = snapshotId
    ? JSON.stringify(JSON.parse(signature).chart)
    : signature;
  const job = await api<JobResult<{ snapshotId: string }>>(
    `/diagrams/${notebookId}/charts${route}`,
    { method: 'POST', body, signal },
  );
  const result = await awaitJob(job, signal);
  return api<ChartAsset>(
    `/diagrams/${notebookId}/charts/${result.snapshotId}`,
    { signal },
  );
}

function useGenerationLifecycle(
  signature: string,
  request: RefObject<AbortController>,
  setBusy: Dispatch<SetStateAction<boolean>>,
  setResult: Dispatch<SetStateAction<Generated>>,
) {
  const previous = useRef(signature);
  useEffect(() => () => request.current.abort(), [request]);
  useEffect(() => {
    request.current.abort();
    setBusy(false);
    if (previous.current !== signature) setResult(null);
    previous.current = signature;
  }, [signature, request, setBusy, setResult]);
}
