import { useEffect, useState } from 'react';
import { AuthoringFields } from './AuthoringFields';
import type { Connector } from '../etl/types';
import { ProjectEnvironment } from '../knowledge/ProjectEnvironment';
import { useEditor } from './useEditor';
import { formatTimestamp } from '../components/formatTimestamp';
import { Connections } from './Connections';
import { type Datascript, type Run } from './types';

export function Editor({
  initial,
  initialError = '',
  connectors,
  onClose,
  onDataset,
}: {
  initial: Datascript;
  initialError?: string;
  connectors: Connector[];
  onClose: () => void;
  onDataset: (id: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const {
    saved,
    value,
    edit,
    error,
    setError,
    validation,
    setValidation,
    busy,
    libraries,
    setLibraries,
    run,
    script,
    active,
    ready,
    execute,
    validate,
  } = useEditor(initial, initialError);
  useEffect(() => {
    const guard = (event: Event) => {
      if (busy || pending) event.preventDefault();
    };
    window.addEventListener('studio-before-navigate', guard);
    return () => window.removeEventListener('studio-before-navigate', guard);
  }, [busy, pending]);
  const statuses: Record<string, string> = {
    saved: 'Salvato',
    dirty: 'Modifiche in attesa',
    saving: 'Salvataggio…',
    error: 'Salvataggio fallito',
    conflict: 'Conflitto tra revisioni',
  };
  return (
    <section
      className="datascript-editor bg-ink-950 overflow-auto p-6"
      aria-label="Editor Datascript"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2>Datascript</h2>
        <span role="status">{statuses[saved.status]}</span>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={() => setLibraries(true)}>
            Librerie
          </button>
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => void validate()}
          >
            Valida
          </button>
          <button
            className="btn-primary"
            disabled={busy || pending || active || !ready}
            onClick={() => void execute()}
          >
            Esegui
          </button>
          <button
            className="btn-secondary"
            disabled={busy || pending}
            onClick={async () => {
              if (await saved.flush()) onClose();
            }}
          >
            Chiudi
          </button>
        </div>
      </header>
      {!ready && (
        <p role="status" className="mb-4">
          Ambiente Python non pronto. Apri Librerie e attendi la preparazione.
        </p>
      )}
      {(error || saved.error) && <p role="alert">{error || saved.error}</p>}
      {saved.status === 'error' && (
        <button onClick={() => void saved.flush()}>Riprova salvataggio</button>
      )}
      <div inert={busy} className="space-y-4">
        <div className="etl-form grid grid-cols-2 gap-4">
          <label>
            Nome
            <input
              value={value.name}
              onChange={(e) => edit({ ...value, name: e.target.value })}
            />
          </label>
          <label>
            Descrizione
            <input
              value={value.description}
              onChange={(e) => edit({ ...value, description: e.target.value })}
            />
          </label>
        </div>
        <AuthoringFields
          projectId={initial.projectId}
          value={value}
          connectors={connectors}
          onChange={(next) => {
            edit({ ...value, ...next });
            setValidation('');
          }}
          onError={setError}
          onPending={setPending}
        />
        <Connections
          value={value}
          connectors={connectors}
          onChange={edit}
          onError={setError}
        />
      </div>
      {validation && (
        <p role="status" className="my-3">
          {validation}
        </p>
      )}
      <RunResult
        run={run}
        script={script}
        onDataset={async (id) => {
          if (await saved.flush()) onDataset(id);
        }}
      />
      {libraries && (
        <ProjectEnvironment
          projectId={initial.projectId}
          onClose={() => setLibraries(false)}
        />
      )}
    </section>
  );
}

function RunResult({
  run,
  script,
  onDataset,
}: {
  run: Run | null;
  script: Datascript;
  onDataset: (id: string) => void;
}) {
  const runStatuses: Record<string, string> = {
    queued: 'In coda',
    running: 'In esecuzione',
    completed: 'Completato',
    failed: 'Fallito',
    interrupted: 'Interrotto',
  };

  return (
    <div className="card p-4 mt-4 space-y-3">
      <p>
        Ultimo lancio:{' '}
        {script.lastStartedAt ? formatTimestamp(script.lastStartedAt) : 'Mai'}
      </p>
      {run && (
        <p>
          {runStatuses[run.status]} · Revisione {run.revision}
        </p>
      )}
      {run?.error && (
        <pre role="alert" className="whitespace-pre-wrap">
          {run.error}
        </pre>
      )}
      {run?.logs && (
        <pre aria-label="Log esecuzione" className="whitespace-pre-wrap">
          {run.logs}
        </pre>
      )}
      {script.outputDatasetId && (
        <button
          className="btn-secondary"
          onClick={async () => {
            onDataset(script.outputDatasetId!);
          }}
        >
          Apri Dataset
        </button>
      )}
    </div>
  );
}
