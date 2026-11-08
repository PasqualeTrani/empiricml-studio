import { useEffect, useRef, useState } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { formatTimestamp } from '../components/formatTimestamp';
import { api, post } from '../api';
import { CardDeleteButton } from '../components/CardDeleteButton';
import { useModalFocus } from '../hooks/useModalFocus';
import type { Dashboard, Source, Summary } from './types';
import './dashboard.css';
import { openForEditing } from './useDashboard';

export function DashboardCollection({
  items,
  datasets,
  onOpen,
  onDelete,
}: {
  items: Summary[];
  datasets: { id: string; name: string }[];
  onOpen?: (item: Dashboard) => void;
  onDelete: (item: Summary) => void;
}) {
  const [error, setError] = useState('');
  async function open(id: string) {
    try {
      onOpen?.(await api<Dashboard>(`/dashboards/${id}`));
    } catch (failure) {
      setError(String(failure));
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {items.length === 0 ? (
        <div className="card p-12 text-center">
          <h3>Nessuna dashboard</h3>
          <p className="text-slate-400">
            Crea una dashboard per monitorare KPI ed esplorare i dataset del
            progetto.
          </p>
        </div>
      ) : (
        <div className="dashboard-collection">
          {items.map((item) => (
            <article key={item.id} className="card dashboard-card">
              <button
                className="dashboard-card-open"
                aria-label={item.title}
                onClick={() => void open(item.id)}
              >
                <LayoutDashboard size={24} aria-hidden="true" />
                <h3>{item.title}</h3>
                <p>
                  {item.datasetIds
                    .map(
                      (id) =>
                        datasets.find((dataset) => dataset.id === id)?.name ||
                        id,
                    )
                    .join(', ')}
                </p>
                <p>
                  {item.pageCount} {item.pageCount === 1 ? 'pagina' : 'pagine'}
                </p>
                <time dateTime={item.updatedAt}>
                  {formatTimestamp(item.updatedAt)}
                </time>
              </button>
              <CardDeleteButton
                className="dashboard-card-delete"
                onDelete={() => onDelete(item)}
                aria-label={`Elimina dashboard ${item.title}`}
              />
            </article>
          ))}
        </div>
      )}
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
