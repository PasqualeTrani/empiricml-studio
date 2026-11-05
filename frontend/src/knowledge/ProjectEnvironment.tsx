import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { navigateStudio } from './navigation';
import { useModalFocus } from '../hooks/useModalFocus';

export type Environment = {
  activeVersion: string | null;
  pythonVersion?: string;
  packages: { name: string; version: string }[];
  operation: { id: string; status: string; error: string | null };
};

export function ProjectEnvironment({
  projectId,
  onClose,
}: {
  projectId: string;
  onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useModalFocus(true, onClose, closeButton);
  const [state, setState] = useState<Environment | null>(null);
  const [name, setName] = useState('');
  const [version, setVersion] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/projects/${projectId}/python-environment`;
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () =>
      api<Environment>(path, { signal: controller.signal })
        .then(setState)
        .catch((failure) => {
          if (!controller.signal.aborted) setError(String(failure));
        });
    void refresh();
    const interval = setInterval(refresh, 2000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [path]);
  async function perform(suffix: string, body: unknown) {
    setBusy(true);
    setError('');
    try {
      setState(await post<Environment>(path + suffix, body));
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  const working =
    busy ||
    ['queued', 'running', 'approved', 'awaiting-confirmation'].includes(
      state?.operation.status || '',
    );
  return (
    <dialog
      open
      role="dialog"
      aria-modal="true"
      className="studio-environment card"
      aria-label="Ambiente del progetto"
    >
      <button ref={closeButton} className="btn-secondary" onClick={onClose}>
        Chiudi
      </button>
      <h2>Ambiente del progetto</h2>
      <p>Le modifiche riguardano tutti i notebook di questo progetto.</p>
      <p>
        Python {state?.pythonVersion || '3.12'} · Ambiente{' '}
        {state?.activeVersion?.slice(0, 8) || 'in preparazione'}
      </p>
      <p role="status">{environmentStatus(state?.operation.status)}</p>
      {(error || state?.operation.error) && (
        <p role="alert">{error || state?.operation.error}</p>
      )}
      {state?.operation.status === 'awaiting-confirmation' && (
        <div>
          <p>
            Il nuovo ambiente è pronto. Arrestare tutte le sessioni Python del
            progetto? Le variabili in memoria andranno perse. Notebook e output
            salvati saranno conservati.
          </p>
          <button
            className="btn-primary"
            disabled={busy}
            onClick={() =>
              void navigateStudio(() => {
                void perform('/decision', {
                  operationId: state.operation.id,
                  accept: true,
                });
              })
            }
          >
            Arresta le sessioni e applica
          </button>
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() =>
              void perform('/decision', {
                operationId: state.operation.id,
                accept: false,
              })
            }
          >
            Annulla modifica
          </button>
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void perform('/packages', { name, version: version || null });
        }}
      >
        <label>
          Pacchetto
          <input
            required
            aria-label="Pacchetto"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          Versione (facoltativa)
          <input
            aria-label="Versione pacchetto"
            value={version}
            onChange={(event) => setVersion(event.target.value)}
          />
        </label>
        <button
          className="btn-primary"
          disabled={working || !state?.activeVersion}
        >
          Installa pacchetto
        </button>
      </form>
      <button
        className="btn-secondary"
        disabled={working}
        onClick={() => void perform('/reset', {})}
      >
        {state?.activeVersion
          ? 'Ripristina ambiente base'
          : 'Riprova preparazione'}
      </button>
      <ul>
        {state?.packages.map((item) => (
          <li key={item.name}>
            {item.name} {item.version}
          </li>
        ))}
      </ul>
    </dialog>
  );
}

export function environmentStatus(status?: string) {
  return (
    (
      {
        queued: 'In coda',
        running: 'Preparazione ambiente…',
        approved: 'Attivazione…',
        completed: 'Ambiente disponibile',
        failed: 'Preparazione non riuscita',
        cancelled: 'Modifica annullata',
        'awaiting-confirmation': 'In attesa di conferma',
      } as Record<string, string>
    )[status || ''] || 'Caricamento ambiente…'
  );
}
