import { useSnapshotLease } from '../deployments/useSnapshotLease';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Definition, Source } from './types';

export function useSources(projectId: string, definition: Definition) {
  const [latest, setLatest] = useState<Source[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, Source>>({});
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [refreshKey, setRefreshKey] = useState(0);
  const leaseError = useSnapshotLease(
    Object.values(versions).filter(Boolean),
    refreshKey,
  );
  const [error, setError] = useState('');
  const [sourceLoading, setSourceLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const next = await api<Source[]>(
          `/projects/${projectId}/dashboard-sources?protect=true`,
          { signal: controller.signal },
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
  }, [projectId]);
  const sources = latest.map(
    (source) => snapshots[versions[source.id]] || source,
  );
  const stale = hasNewVersions(latest, definition.datasetIds, versions);
  const refresh = () => {
    setRefreshKey((value) => value + 1);
    setVersions(
      Object.fromEntries(latest.map((source) => [source.id, source.versionId])),
    );
  };
  return {
    sources,
    versions,
    stale,
    refresh,
    sourceError: error || leaseError,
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
