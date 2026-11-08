import { statusLabel as jobStatusLabel } from '../components/ExperimentStatus';
import type { Experiment } from '../types/empiric';
import { formatTimestamp } from '../components/formatTimestamp';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { ScheduleEditor } from './ScheduleEditor';

interface Deployment {
  id: string;
  name: string;
  status: string;
  activeModelId: string | null;
  outputDatasetId: string;
  error: string | null;
  configuration?: unknown;
  resources?: Record<string, unknown>;
}
interface Execution {
  id: string;
  purpose: string;
  status: string;
  error: string | null;
  createdAt: string;
}
interface Impact {
  deployments: string[];
  datasets: string[];
  etls: string[];
  impactToken: string;
}

export function DeploymentPanel({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<Deployment[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    async function refresh() {
      try {
        const result = await api<Deployment[]>(
          `/projects/${projectId}/deployments`,
        );
        if (alive) setItems(result);
      } catch (failure) {
        if (alive) setError(String(failure));
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [projectId]);
  return (
    <div className="space-y-4">
      <h2>Pannello di Controllo</h2>
      {error && <p role="alert">{error}</p>}
      {!items.length && (
        <p>
          Nessun deploy. Seleziona un esperimento completato nel laboratorio e
          scegli Deploy.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {items.map((item) => (
          <button
            className="card p-4 text-left"
            key={item.id}
            onClick={() => setSelected(item.id)}
          >
            <strong>{item.name}</strong>
            <p>{statusLabel(item.status)}</p>
          </button>
        ))}
      </div>
      {selected && <DeploymentDetail key={selected} id={selected} />}
    </div>
  );
}

function DeploymentDetail({ id }: { id: string }) {
  const requests = useRef<Record<string, string>>({});
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [runs, setRuns] = useState<Execution[]>([]);
  const [detail, setDetail] = useState<unknown>(null);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useDeploymentPolling(id, setDeployment, setRuns, setError);
  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  if (!deployment) return <p>Caricamento deploy…</p>;
  const available = deployment.status === 'active';
  return (
    <section className="card p-5 space-y-4">
      <h3>{deployment.name}</h3>
      <p>
        Stato: {statusLabel(deployment.status)} · Modello attivo:{' '}
        {deployment.activeModelId || 'Nessuno'}
      </p>
      <p>Dataset delle predizioni: {deployment.outputDatasetId}</p>
      {(error || deployment.error) && (
        <p role="alert">{error || deployment.error}</p>
      )}
      <details>
        <summary>Pipeline e dipendenze congelate</summary>
        <pre className="overflow-auto max-h-96">
          {JSON.stringify(
            {
              configuration: deployment.configuration,
              resources: deployment.resources,
            },
            null,
            2,
          )}
        </pre>
      </details>
      <ScheduleEditor
        resourceId={id}
        purpose="training"
        title="Pianificazione training"
      />
      <ScheduleEditor
        resourceId={id}
        purpose="inference"
        title="Pianificazione inferenza"
      />
      <div className="flex flex-wrap gap-2">
        {(['training', 'inference'] as const).map((purpose) => (
          <button
            key={purpose}
            className="btn-secondary"
            disabled={busy || !available}
            onClick={() =>
              void act(async () => {
                requests.current[purpose] ??= crypto.randomUUID();
                await post(`/resources/${id}/executions/${purpose}`, {
                  requestId: requests.current[purpose],
                });
                delete requests.current[purpose];
              })
            }
          >
            {purpose === 'training' ? 'Avvia training' : 'Avvia inferenza'}
          </button>
        ))}
        <button
          className="btn-secondary"
          disabled={busy}
          onClick={() =>
            void act(async () =>
              setDetail(await api(`/deployments/${id}/models`)),
            )
          }
        >
          Versioni modelli
        </button>
        <button
          className="btn-secondary"
          disabled={
            busy ||
            ['archived', 'deleted', 'removing'].includes(deployment.status)
          }
          onClick={() =>
            void act(async () =>
              setImpact(await api<Impact>(`/deployments/${id}/removal-impact`)),
            )
          }
        >
          Rimuovi deploy
        </button>
      </div>
      {impact && (
        <div className="card p-4 space-y-2">
          <h4>Conferma impatto della rimozione</h4>
          <p>
            Le automazioni dipendenti saranno disabilitate. I risultati ancora
            referenziati saranno conservati.
          </p>
          <pre className="overflow-auto">{JSON.stringify(impact, null, 2)}</pre>
          <div className="flex gap-2">
            {(['archive', 'delete'] as const).map((action) => (
              <button
                className="btn-secondary"
                disabled={busy}
                key={action}
                onClick={() =>
                  void act(async () => {
                    await post(`/deployments/${id}/removal`, {
                      action,
                      impactToken: impact.impactToken,
                    });
                    setImpact(null);
                  })
                }
              >
                {action === 'archive'
                  ? 'Conferma archiviazione'
                  : 'Conferma eliminazione'}
              </button>
            ))}
            <button className="btn-secondary" onClick={() => setImpact(null)}>
              Annulla
            </button>
          </div>
        </div>
      )}
      <RunList
        runs={runs}
        onOpen={(runId) =>
          void act(async () => setDetail(await api(`/executions/${runId}`)))
        }
      />
      {detail !== null && (
        <pre className="overflow-auto max-h-96">
          {JSON.stringify(detail, null, 2)}
        </pre>
      )}
    </section>
  );
}

function useDeploymentPolling(
  id: string,
  setDeployment: (item: Deployment) => void,
  setRuns: (runs: Execution[]) => void,
  setError: (message: string) => void,
) {
  useEffect(() => {
    let alive = true;
    async function refresh() {
      try {
        const [item, history] = await Promise.all([
          api<Deployment>(`/deployments/${id}`),
          api<{ items: Execution[] }>(`/resources/${id}/executions`),
        ]);
        if (alive) {
          setDeployment(item);
          setRuns(history.items);
        }
      } catch (failure) {
        if (alive) setError(String(failure));
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [id, setDeployment, setRuns, setError]);
}

function RunList({
  runs,
  onOpen,
}: {
  runs: Execution[];
  onOpen: (id: string) => void;
}) {
  return (
    <>
      <h4>Esecuzioni recenti</h4>
      <ul>
        {runs.map((run) => (
          <li key={run.id}>
            <button
              type="button"
              className="text-left"
              onClick={() => onOpen(run.id)}
            >
              {run.purpose} · {statusLabel(run.status)} ·{' '}
              {formatTimestamp(run.createdAt)}
            </button>
            {run.error && <p role="alert">{run.error}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    initializing: 'Inizializzazione',
    active: 'Attivo',
    cancelled: 'Annullato',
    blocked: 'Bloccato',
    removing: 'Rimozione in corso',
    archived: 'Archiviato',
    deleted: 'Eliminato',
  };
  return (
    jobStatusLabel(status as Experiment['status']) || labels[status] || status
  );
}
