import type { Pipeline } from '../pipelines/types';
import { useEffect } from 'react';
import { api } from '../api';
import type { EtlOperation, ProjectDataset } from './types';
export function useEtlSources(
  projectId: string,
  {
    setCatalog,
    setDatasets,
    setPipelines,
    setError,
  }: {
    setCatalog: (items: EtlOperation[]) => void;
    setDatasets: (items: ProjectDataset[]) => void;
    setPipelines: (items: Pipeline[]) => void;
    setError: (message: string) => void;
  },
) {
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<EtlOperation[]>('/etl-catalog', options),
      api<ProjectDataset[]>(`/projects/${projectId}/datasets`, options),
      api<Pipeline[]>(`/projects/${projectId}/pipelines`, options),
    ])
      .then(([c, sources, pipelines]) => {
        if (controller.signal.aborted) return;
        setPipelines(pipelines);
        setCatalog(c);
        setDatasets(sources);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    const timer = setInterval(() => {
      void Promise.all([
        api<ProjectDataset[]>(`/projects/${projectId}/datasets`, options),
        api<Pipeline[]>(`/projects/${projectId}/pipelines`, options),
      ])
        .then(([sources, pipelines]) => {
          if (controller.signal.aborted) return;
          setDatasets(sources);
          setPipelines(pipelines);
        })
        .catch((failure) => {
          if (!controller.signal.aborted) setError(String(failure));
        });
    }, 1500);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [projectId, setError, setCatalog, setDatasets, setPipelines]);
}
