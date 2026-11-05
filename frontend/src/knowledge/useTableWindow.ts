import { useEffect, useState } from 'react';
import { api } from '../api';
import { awaitJob, type JobResult } from '../etl/awaitJob';
import { cachedWindow, cacheWindow, retainTableCache } from './tableCache';
import type { TableQuery, TableWindow } from './tableTypes';

export async function requestTable<T>(
  notebookId: string,
  assetId: string,
  query: TableQuery,
  signal: AbortSignal,
) {
  let jobId: string | undefined;
  const cancel = () => {
    if (jobId)
      void api(`/diagrams/${notebookId}/queries/${jobId}`, {
        method: 'DELETE',
      }).catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    // Keep the submission response so even a cancellation during POST can cancel its server job.
    const job = await api<JobResult<T>>(
      `/diagrams/${notebookId}/charts/${assetId}/queries`,
      { method: 'POST', body: JSON.stringify(query) },
    );
    jobId = job.id;
    if (signal.aborted) {
      cancel();
      throw new DOMException('Aborted', 'AbortError');
    }
    return { result: await awaitJob(job, signal), jobId };
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

export function useTableWindow(
  notebookId: string,
  assetId: string,
  query: TableQuery,
) {
  const signature = JSON.stringify(query);
  const key = `${assetId}:${signature}`;
  const [state, setState] = useState<{
    key: string;
    value?: TableWindow;
    error?: string;
  }>();
  useEffect(() => retainTableCache(notebookId), [notebookId]);
  useEffect(() => {
    const cached = cachedWindow(notebookId, key);
    if (cached) {
      setState({ key, value: cached });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void requestTable<TableWindow>(
        notebookId,
        assetId,
        JSON.parse(signature),
        controller.signal,
      )
        .then(({ result }) => {
          if (!controller.signal.aborted) {
            cacheWindow(notebookId, assetId, key, result);
            setState({ key, value: result });
          }
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setState({ key, error: String(error) });
        });
    }, 80);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [notebookId, assetId, signature, key]);
  return state?.key === key ? state : undefined;
}
