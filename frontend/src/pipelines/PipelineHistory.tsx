import { useEffect, useState } from 'react';
import { api } from '../api';
import { formatTimestamp } from '../components/formatTimestamp';
import type { PipelineRun } from './types';

export function PipelineHistory({
  id,
  revision,
  latest,
}: {
  id: string;
  revision: number;
  latest: string | null;
}) {
  const [runs, setRuns] = useState<PipelineRun[]>([]);
  const [events, setEvents] = useState<
    { id: string; scheduledAt: string; status: string; reason: string | null }[]
  >([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<PipelineRun[]>(`/pipelines/${id}/runs`, {
        signal: controller.signal,
      }),
      api<typeof events>(`/pipelines/${id}/schedule-events`, {
        signal: controller.signal,
      }),
    ])
      .then(([history, schedule]) => {
        if (!controller.signal.aborted) {
          setRuns(history);
          setEvents(schedule);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    return () => controller.abort();
  }, [id, revision, latest]);
  return (
    <details className="pipeline-history">
      <summary>Storico Training · configurazione salvata r{revision}</summary>
      {error && <p role="alert">{error}</p>}
      {!runs.length && <p>Nessun training eseguito.</p>}
      {runs.map((run) => (
        <details key={run.id}>
          <summary>
            {formatTimestamp(run.createdAt)} · {run.status} · r{run.revision}
            {run.id === latest ? ' · Ultimo modello valido' : ''}
          </summary>
          <p>
            Origine: {run.trigger} · Snapshot:{' '}
            {run.snapshotId || 'In attesa del caricamento'}
          </p>
          {run.revision !== revision && (
            <p>
              La configurazione salvata differisce da quella di questo training.
            </p>
          )}
          {run.error && <p role="alert">{run.error}</p>}
          <pre>{JSON.stringify(run.configuration, null, 2)}</pre>
        </details>
      ))}
      <details>
        <summary>Avvii schedulati</summary>
        {events.map((event) => (
          <p key={event.id}>
            {formatTimestamp(event.scheduledAt)} · {event.status} {event.reason}
          </p>
        ))}
      </details>
    </details>
  );
}
