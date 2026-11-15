import { MetaRows } from '../etl/DataCards';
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
        <div className="collection-grid dashboard-collection">
          {items.map((item) => (
            <article
              key={item.id}
              className="card card-hover p-4 group"
              onClick={() => void open(item.id)}
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0">
                  <LayoutDashboard
                    size={18}
                    className="text-teal-400"
                    aria-hidden="true"
                  />
                </div>
                <button className="min-w-0 flex-1 truncate text-left font-semibold text-slate-100 group-hover:text-primary">
                  {item.title}
                </button>
                <CardDeleteButton
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-500 hover:text-error p-1 rounded-md transition"
                  onDelete={() => onDelete(item)}
                  aria-label={`Elimina dashboard ${item.title}`}
                />
              </div>
              <MetaRows
                rows={[
                  [
                    'Dataset',
                    item.datasetIds
                      .map(
                        (id) =>
                          datasets.find((dataset) => dataset.id === id)?.name ||
                          id,
                      )
                      .join(', '),
                  ],
                  ['Pagine', String(item.pageCount)],
                  ['Aggiornato', formatTimestamp(item.updatedAt)],
                ]}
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
