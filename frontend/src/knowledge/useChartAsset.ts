import { useEffect, useState } from 'react';
import { api } from '../api';
import type { ChartAsset } from './chartTypes';
export function useChartAsset(
  notebookId: string,
  snapshotId?: string,
  summary = false,
  enabled = true,
) {
  const [state, setState] = useState<{
    id: string;
    asset?: ChartAsset;
    error?: string;
  }>();
  useEffect(() => {
    if (!snapshotId || !enabled) return;
    const controller = new AbortController();
    void api<ChartAsset>(
      `/diagrams/${notebookId}/charts/${snapshotId}${summary ? '?summary=true' : ''}`,
      {
        signal: controller.signal,
      },
    )
      .then((asset) => {
        if (!controller.signal.aborted) setState({ id: snapshotId, asset });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState({ id: snapshotId, error: String(error) });
      });
    return () => controller.abort();
  }, [notebookId, snapshotId, summary, enabled]);
  return state?.id === snapshotId ? state : undefined;
}
