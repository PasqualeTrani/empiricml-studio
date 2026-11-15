import { useRef, useState } from 'react';
import { post } from '../api';
import type { Connector } from '../etl/types';
import { useModalFocus } from '../hooks/useModalFocus';
import { AuthoringFields } from './AuthoringFields';
import { defaults, type Datascript } from './types';

export function Create({
  projectId,
  connectors,
  onOpen,
  onClose,
}: {
  projectId: string;
  connectors: Connector[];
  onOpen: (script: Datascript) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(defaults);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const focus = useRef<HTMLInputElement>(null);
  useModalFocus(
    true,
    () => {
      if (!busy) onClose();
    },
    focus,
  );
  async function create(form: HTMLFormElement) {
    if (busy || pending) return;
    setBusy(true);
    setError('');
    try {
      const data = new FormData(form);
      const script = await post<Datascript>(
        `/projects/${projectId}/datascripts`,
        {
          name: data.get('name'),
          description: data.get('description'),
          ...value,
        },
      );
      onOpen(script);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="editor-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80"
      role="dialog"
      aria-modal="true"
      aria-label="Nuovo Datascript"
    >
      <form
        className="card etl-form p-6 w-full max-w-2xl max-h-[90vh] overflow-auto space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void create(event.currentTarget);
        }}
      >
        <h2>Nuovo Datascript</h2>
        <fieldset disabled={busy} className="space-y-4" inert={busy}>
          <label>
            Nome
            <input
              ref={focus}
              name="name"
              required
              minLength={3}
              defaultValue="Nuovo Datascript"
            />
          </label>
          <label>
            Descrizione
            <textarea name="description" />
          </label>
          <AuthoringFields
            projectId={projectId}
            value={value}
            connectors={connectors}
            onChange={setValue}
            onError={setError}
            onPending={setPending}
          />
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <footer className="flex justify-end gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={onClose}
          >
            Annulla
          </button>
          <button className="btn-primary" disabled={busy || pending}>
            Crea Datascript
          </button>
        </footer>
      </form>
    </div>
  );
}
