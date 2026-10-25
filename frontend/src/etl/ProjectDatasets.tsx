import { useEffect, useState } from 'react';
import { api } from '../api';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { formatTimestamp } from '../components/formatTimestamp';
import { refreshProjectDataset, cancelledPicker } from './localFiles';
import { DatasetForm } from './DatasetForm';
import { DatasetDetail } from './DatasetDetail';
import type { Connector, Etl, ProjectDataset } from './types';

export function ProjectDatasets({
  projectId,
  onOpen,
  onRefresh,
}: {
  projectId: string;
  onOpen: (etl: Etl) => void;
  onRefresh?: () => void | Promise<void>;
}) {
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [editing, setEditing] = useState<ProjectDataset | 'new' | null>(null);
  const [detail, setDetail] = useState<ProjectDataset | null>(null);
  const [deleting, setDeleting] = useState<ProjectDataset | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const [data, sources] = await Promise.all([
          api<ProjectDataset[]>(`/projects/${projectId}/datasets`, {
            signal: controller.signal,
          }),
          api<Connector[]>(`/projects/${projectId}/connectors`, {
            signal: controller.signal,
          }),
        ]);
        if (!controller.signal.aborted) {
          setDatasets(data);
          setConnectors(sources);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(String(failure));
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 1500);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [projectId, revision]);
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      setRevision((r) => r + 1);
      await onRefresh?.();
    } catch (failure) {
      if (!cancelledPicker(failure)) setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="etl-project-section">
      <header>
        <h2>Dataset ({datasets.length})</h2>
        <button className="primary-action" onClick={() => setEditing('new')}>
          + Nuovo Dataset
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!datasets.length && (
        <p>Crea un Dataset da un connettore oppure esegui un ETL.</p>
      )}
      <div className="etl-resource-grid">
        {datasets.map((dataset) => {
          const active = ['queued', 'running'].includes(
            dataset.operation?.status || '',
          );
          return (
            <article key={dataset.id}>
              <h3>{dataset.name}</h3>
              <span
                className={`dataset-origin dataset-origin-${dataset.origin}`}
              >
                {dataset.origin === 'connector' ? 'Da connettore' : 'Da ETL'}
              </span>
              {dataset.description && <p>{dataset.description}</p>}
              <p>
                {dataset.currentVersion
                  ? `${dataset.currentVersion.rows} righe · ${dataset.currentVersion.columns.length} colonne`
                  : 'Nessuna versione pronta'}
              </p>
              {dataset.currentVersion && (
                <p>
                  Ultimo aggiornamento:{' '}
                  {formatTimestamp(dataset.currentVersion.createdAt)}
                </p>
              )}
              {dataset.operation && (
                <p role="status">
                  {dataset.operation.status}
                  {dataset.operation.error && ` · ${dataset.operation.error}`}
                </p>
              )}
              <div className="etl-actions">
                <button disabled={active} onClick={() => setEditing(dataset)}>
                  Modifica
                </button>
                <button onClick={() => setDetail(dataset)}>
                  Anteprima e versioni
                </button>
                {dataset.currentVersionId && (
                  <a
                    href={`/api/v1/datasets/${dataset.currentVersionId}/download`}
                  >
                    Scarica Parquet
                  </a>
                )}
                {dataset.origin === 'connector' ? (
                  <button
                    disabled={busy || active}
                    onClick={() =>
                      void action(async () => {
                        await refreshProjectDataset(dataset, connectors);
                      })
                    }
                  >
                    Aggiorna
                  </button>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void action(async () =>
                        onOpen(await api<Etl>(`/etls/${dataset.source.etlId}`)),
                      )
                    }
                  >
                    Apri ETL
                  </button>
                )}
                <button disabled={active} onClick={() => setDeleting(dataset)}>
                  Elimina
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {editing && (
        <DatasetForm
          projectId={projectId}
          connectors={connectors}
          initial={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setRevision((r) => r + 1);
            void onRefresh?.();
          }}
        />
      )}
      {detail && (
        <DatasetDetail dataset={detail} onClose={() => setDetail(null)} />
      )}
      <ConfirmDeleteModal
        isOpen={!!deleting}
        itemName={deleting?.name || ''}
        itemType="Dataset"
        title="Elimina Dataset"
        warningMessage="Saranno eliminate tutte le versioni. Le dipendenze in uso impediscono la cancellazione."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await api(`/records/${deleting.id}`, { method: 'DELETE' });
          setDeleting(null);
          setRevision((r) => r + 1);
          await onRefresh?.();
        }}
      />
    </section>
  );
}
