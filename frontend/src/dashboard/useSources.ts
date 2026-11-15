import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Definition, Source } from './types';

export function useSources(projectId: string, definition: Definition) {
  const modeKey = readModeKey(definition);
  const [latest, setLatest] = useState<Source[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, Source>>({});
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [sourceLoading, setSourceLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setVersions({});
    setSourceLoading(true);
    const load = async () => {
      try {
        const next = await requestSources(
          projectId,
          modeKey,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setError('');
        setLatest(next);
        setSnapshots((current) => ({
          ...current,
          ...Object.fromEntries(next.map((s) => [s.versionId, s])),
        }));
        setVersions((current) => ({
          ...Object.fromEntries(next.map((s) => [s.id, s.versionId])),
          ...current,
        }));
      } catch (failure) {
        if (!controller.signal.aborted) setError(String(failure));
      } finally {
        if (!controller.signal.aborted) setSourceLoading(false);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [projectId, modeKey]);
  const sources = selectedSources(latest, snapshots, versions);
  const stale = hasNewVersions(latest, definition.datasetIds, versions);
  const refresh = () =>
    setVersions(
      Object.fromEntries(latest.map((source) => [source.id, source.versionId])),
    );
  return {
    sources,
    versions,
    stale,
    refresh,
    sourceError: error,
    sourceLoading,
  };
}

function hasNewVersions(
  latest: Source[],
  datasetIds: string[],
  versions: Record<string, string>,
) {
  return latest.some(
    (source) =>
      datasetIds.includes(source.id) &&
      versions[source.id] &&
      versions[source.id] !== source.versionId,
  );
}

function readModeKey(definition: Definition) {
  return JSON.stringify(definition.readModes || {});
}
function requestSources(
  projectId: string,
  modeKey: string,
  signal: AbortSignal,
) {
  return api<Source[]>(
    `/projects/${projectId}/dashboard-sources`,
    Object.keys(JSON.parse(modeKey)).length
      ? { signal, method: 'POST', body: modeKey }
      : { signal },
  );
}
function selectedSources(
  latest: Source[],
  snapshots: Record<string, Source>,
  versions: Record<string, string>,
) {
  return latest.map((source) => snapshots[versions[source.id]] || source);
}
