import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { formatTimestamp } from '../components/formatTimestamp';
import { useModalFocus } from '../hooks/useModalFocus';
import { DatasetSettingsFields, defaultSettings } from './DatasetSettings';
import type { ProjectDataset } from './types';

type ScheduleEvent = {
  id: string;
  scheduledAt: string;
  status: string;
  reason: string | null;
};

export function DatasetConfiguration({
  dataset,
  onSaved,
  onClose,
}: {
  dataset: ProjectDataset;
  onSaved: (dataset: ProjectDataset) => void;
  onClose: () => void;
}) {
  const focus = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(dataset.name);
  const [description, setDescription] = useState(dataset.description);
  const [settings, setSettings] = useState(
    dataset.datasetSettings || defaultSettings,
  );
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useModalFocus(
    true,
    () => {
      if (!busy) onClose();
    },
    focus,
  );
  useEffect(() => {
    const controller = new AbortController();
    void api<ScheduleEvent[]>(
      `/project-datasets/${dataset.id}/schedule-events`,
      { signal: controller.signal },
    ).then(setEvents, (failure) => {
      if (!controller.signal.aborted) setError(String(failure));
    });
    return () => controller.abort();
  }, [dataset.id]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const current = await api<ProjectDataset>(
        `/project-datasets/${dataset.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            ...settings,
            name,
            description,
            revision: dataset.revision,
          }),
        },
      );
      onSaved(current);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Configurazione dataset"
    >
      <form
        className="card etl-form p-6 space-y-4 max-h-[90vh] overflow-auto"
        onSubmit={(event) => void save(event)}
      >
        <h2>Configurazione dataset</h2>
        <fieldset disabled={busy}>
          <label>
            Nome
            <input
              ref={focus}
              required
              minLength={3}
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Descrizione
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <fieldset disabled={dataset.origin === 'independent'}>
            <DatasetSettingsFields
              managedBy={dataset.scheduleOwnerName}
              value={settings}
              onChange={setSettings}
              locked={!!dataset.currentVersionId}
            />
          </fieldset>
        </fieldset>
        <details>
          <summary>Avvii schedulati recenti</summary>
          <ul>
            {events
              .slice(-10)
              .reverse()
              .map((entry) => (
                <li key={entry.id}>
                  {formatTimestamp(entry.scheduledAt)} · {entry.status}{' '}
                  {entry.reason}
                </li>
              ))}
          </ul>
        </details>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>Salva configurazione</button>
        <button type="button" disabled={busy} onClick={onClose}>
          Annulla
        </button>
      </form>
    </div>
  );
}
