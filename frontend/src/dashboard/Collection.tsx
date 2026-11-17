import { ResourceTable } from '../components/ResourceTable';
import { useEffect, useRef, useState } from 'react';
import { formatTimestamp } from '../components/formatTimestamp';
import { api, post } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import type { Dashboard, Source, Summary } from './types';
import './dashboard.css';
import { openForEditing } from './useDashboard';

export function DashboardCollection({
  items,
  onOpen,
  onDelete,
  onRefresh,
  loading = false,
}: {
  items: Summary[];
  onOpen?: (item: Dashboard) => void;
  onDelete: (item: Summary) => void;
  onRefresh?: () => void;
  loading?: boolean;
}) {
  const [error, setError] = useState('');
  async function perform(operation: () => Promise<void>) {
    try {
      await operation();
    } catch (failure) {
      setError(String(failure));
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <ResourceTable
        loading={loading}
        label="Dashboard"
        items={items}
        onOpen={(item) =>
          void perform(async () => {
            onOpen?.(await api<Dashboard>(`/dashboards/${item.id}`));
          })
        }
        columns={[
          { label: 'Nome', value: (item) => item.title },
          { label: 'Descrizione', value: (item) => item.description || '' },
          {
            label: 'Creazione (UTC)',
            value: (item) => Date.parse(item.createdAt),
            render: (item) => formatTimestamp(item.createdAt),
          },
          {
            label: 'Ultimo Aggiornamento (UTC)',
            value: (item) => Date.parse(item.updatedAt),
            render: (item) => formatTimestamp(item.updatedAt),
          },
          { label: 'Schedulazione', value: () => 'Non disponibile' },
        ]}
        actions={(item) => [
          {
            label: 'Duplica',
            run: () =>
              void perform(async () => {
                await post(`/dashboards/${item.id}/copies`, undefined);
                onRefresh?.();
              }),
          },
          {
            label: 'Schedula',
            disabled: true,
            explanation: 'Non ancora disponibile',
          },
          { label: 'Elimina', run: () => onDelete(item) },
        ]}
      />
    </>
  );
}
export function CreateDashboard({
  projectId,
  onOpen,
  onClose,
}: {
  projectId: string;
  onOpen: (item: Dashboard) => void;
  onClose: () => void;
}) {
  const [sources, setSources] = useState<Source[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [datasetIds, setDatasets] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useModalFocus(true, onClose, input);
  useEffect(() => {
    const controller = new AbortController();
    void api<Source[]>(`/projects/${projectId}/dashboard-sources`, {
      signal: controller.signal,
    })
      .then(setSources)
      .catch((error) => {
        if (!controller.signal.aborted) setError(String(error));
      });
    return () => controller.abort();
  }, [projectId]);
  return (
    <div
      className="dashboard-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-dashboard-title"
    >
      <form
        className="card"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            onOpen(
              openForEditing(
                await post<Dashboard>(`/projects/${projectId}/dashboards`, {
                  title,
                  description,
                  datasetIds,
                }),
              ),
            );
            onClose();
          } catch (error) {
            setError(String(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 id="create-dashboard-title">Nuova dashboard</h2>
        <label>
          Titolo
          <input
            ref={input}
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </label>
        <label>
          Descrizione (opzionale)
          <input
            value={description}
            maxLength={2000}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <fieldset>
          <legend>Dataset del progetto</legend>
          {sources.map((source) => (
            <label key={source.id}>
              <input
                type="checkbox"
                checked={datasetIds.includes(source.id)}
                onChange={() =>
                  setDatasets((current) =>
                    current.includes(source.id)
                      ? current.filter((id) => id !== source.id)
                      : current.concat(source.id),
                  )
                }
              />
              {source.name} · {source.rows.toLocaleString('it-IT')} righe
            </label>
          ))}
          {!sources.length && (
            <p>È necessario un dataset con una versione disponibile.</p>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            Annulla
          </button>
          <button
            className="btn-primary"
            disabled={busy || !title.trim() || !datasetIds.length}
          >
            Crea dashboard
          </button>
        </footer>
      </form>
    </div>
  );
}
