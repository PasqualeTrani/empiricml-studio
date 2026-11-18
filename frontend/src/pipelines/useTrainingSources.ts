import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Catalog } from '../types/empiric';
import type { ProjectDataset } from '../etl/types';

export function useTrainingDatasets(projectId: string, snapshotId?: string) {
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      try {
        const values = await api<ProjectDataset[]>(
          `/projects/${projectId}/datasets`,
          { signal },
        );
        const snapshot = snapshotId
          ? await api<{ projectDatasetId?: string }>(
              `/datasets/${snapshotId}`,
              { signal },
            )
          : null;
        if (signal.aborted) return;
        setDatasets(values);
        setSourceId(snapshot?.projectDatasetId || '');
      } catch (failure) {
        if (!signal.aborted) setError(String(failure));
      }
    }
    void load();
    return () => controller.abort();
  }, [projectId, snapshotId]);
  return { datasets, sourceId, error };
}

export function useTrainingCatalog(problem: string) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<Catalog>(`/catalogs?problem=${problem}`, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setCatalog(value);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    return () => controller.abort();
  }, [problem]);
  return { catalog, error };
}
