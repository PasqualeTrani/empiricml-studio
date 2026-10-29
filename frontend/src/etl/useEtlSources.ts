import { useEffect } from 'react';
import { api } from '../api';
import type { EtlOperation, ProjectDataset } from './types';
export function useEtlSources(
  projectId: string,
  {
    setCatalog,
    setDatasets,
    setError,
  }: {
    setCatalog: (items: EtlOperation[]) => void;
    setDatasets: (items: ProjectDataset[]) => void;
    setError: (message: string) => void;
  },
) {
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<EtlOperation[]>('/etl-catalog', options),
      api<ProjectDataset[]>(`/projects/${projectId}/datasets`, options),
    ])
      .then(([c, sources]) => {
        setCatalog(c);
        setDatasets(sources);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    const timer = setInterval(() => {
      void api<ProjectDataset[]>(`/projects/${projectId}/datasets`, options)
        .then(setDatasets)
        .catch((failure) => {
          if (!controller.signal.aborted) setError(String(failure));
        });
    }, 1500);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [projectId, setError, setCatalog, setDatasets]);
}
