import { useEffect, useState } from 'react';
import { api } from '../api';
import { DatasetTree } from './DatasetTree';
import { DatasetPreview } from './DatasetPreview';
import type { DatasetPartition, ProjectDataset } from './types';

export function DatasetForm({ initial }: { initial: ProjectDataset }) {
  const [tree, setTree] = useState<DatasetPartition[]>([]);
  const [version, setVersion] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void api<DatasetPartition[]>(`/project-datasets/${initial.id}/tree`, {
      signal: controller.signal,
    }).then(
      (files) => {
        if (controller.signal.aborted) return;
        setTree(files);
        setError('');
        setLoading(false);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        setError(String(failure));
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [initial.id, initial.currentVersionId, initial.revision]);
  return (
    <section
      className="etl-form h-full overflow-auto p-6 space-y-4"
      aria-label="Dataset"
    >
      <h2>{initial.name}</h2>
      {loading && <p role="status">Caricamento…</p>}
      {error && <p role="alert">{error}</p>}
      <DatasetTree files={tree} onPreview={setVersion} />
      {!loading && !error && !tree.length && (
        <p>Nessuna generazione riuscita.</p>
      )}
      {version && (
        <DatasetPreview
          dataset={initial}
          versionId={version}
          onClose={() => setVersion(null)}
        />
      )}
    </section>
  );
}
