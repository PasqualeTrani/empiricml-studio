import { useEffect, useState } from 'react';
import { api } from '../api';
import { DataPreviewTable } from '../components/DataPreviewTable';
import { ResourceWindow } from '../components/ResourceWindow';
import type { Column } from '../types/empiric';
import type { DatasetPartition, ProjectDataset } from './types';

type Preview = DatasetPartition & {
  columns: Column[];
  rows: Record<string, unknown>[];
};

export function DatasetPreview({
  dataset,
  versionId,
  onClose,
}: {
  dataset: ProjectDataset;
  versionId?: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<{
    preview?: Preview | null;
    error?: string;
  }>({});
  useEffect(() => {
    const controller = new AbortController();
    setState({});
    const query = versionId
      ? `?versionId=${encodeURIComponent(versionId)}`
      : '';
    void api<Preview | null>(
      `/project-datasets/${dataset.id}/preview${query}`,
      {
        signal: controller.signal,
      },
    ).then(
      (preview) => {
        if (!controller.signal.aborted) setState({ preview });
      },
      (error) => {
        if (!controller.signal.aborted) setState({ error: String(error) });
      },
    );
    return () => controller.abort();
  }, [dataset.id, versionId]);
  return (
    <ResourceWindow compact title="Anteprima dati" onClose={onClose}>
      <section className="etl-form h-full overflow-auto p-6 space-y-4">
        <h2>{dataset.name}</h2>
        {state.error ? (
          <p role="alert">{state.error}</p>
        ) : state.preview === undefined ? (
          <p role="status">Caricamento…</p>
        ) : state.preview === null ? (
          <p>Nessuna generazione riuscita.</p>
        ) : (
          <>
            <p>{state.preview.logicalPath} · Prime cinque righe</p>
            <div className="dataset-preview-scroll">
              <DataPreviewTable
                columns={state.preview.columns}
                rows={state.preview.rows.slice(0, 5)}
                label="Anteprima dati"
              />
            </div>
          </>
        )}
      </section>
    </ResourceWindow>
  );
}
