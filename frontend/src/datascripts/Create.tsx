import { DatasetSettingsFields } from '../etl/DatasetSettings';
import { LoaderCircle } from 'lucide-react';
import { useCreate } from './useCreate';
import { useRef } from 'react';
import type { Connector } from '../etl/types';
import { useModalFocus } from '../hooks/useModalFocus';
import { AuthoringFields } from './AuthoringFields';
import { type Datascript } from './types';

export function Create({
  projectId,
  connectors,
  onOpen,
  onClose,
  onComplete,
}: {
  projectId: string;
  connectors: Connector[];
  onOpen: (script: Datascript, error: string) => void;
  onComplete: () => void;
  onClose: () => void;
}) {
  const {
    datasetSettings,
    setDatasetSettings,
    value,
    setValue,
    pending,
    setPending,
    busy,
    error,
    setError,
    create,
    close,
  } = useCreate(projectId, onOpen, onComplete, onClose);
  const focus = useRef<HTMLInputElement>(null);
  useModalFocus(true, close, focus);
  return (
    <div
      className="editor-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80"
      role="dialog"
      aria-modal="true"
      aria-label="Nuovo Dataset"
    >
      <form
        aria-busy={busy}
        className="relative card etl-form p-6 w-full max-w-2xl max-h-[90vh] overflow-auto space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void create(event.currentTarget);
        }}
      >
        <h2>Nuovo Dataset</h2>
        <fieldset disabled={busy} className="space-y-4" inert={busy}>
          <label>
            Nome
            <input
              ref={focus}
              name="name"
              required
              minLength={3}
              defaultValue="Nuovo Dataset"
            />
          </label>
          <label>
            Descrizione
            <input name="description" />
          </label>
          <AuthoringFields
            projectId={projectId}
            value={value}
            connectors={connectors}
            onChange={setValue}
            onError={setError}
            onPending={setPending}
          />
          <DatasetSettingsFields
            value={datasetSettings}
            onChange={setDatasetSettings}
          />
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <footer className="flex justify-end gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={close}
          >
            Annulla
          </button>
          <button className="btn-primary" disabled={busy || pending}>
            Crea Dataset
          </button>
        </footer>
      </form>
      {busy && (
        <div
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-ink-950"
          role="status"
          aria-live="polite"
          tabIndex={0}
          ref={(element) => element?.focus()}
        >
          <LoaderCircle className="animate-spin" size={32} aria-hidden="true" />
          Generazione dataset in corso…
        </div>
      )}
    </div>
  );
}
