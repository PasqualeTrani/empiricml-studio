import { useRef, useState } from 'react';
import { api, post } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import { isBrowserConnector, sendLocalFile } from './localFiles';
import { SourceFields } from './SourceFields';
import type { Connector, ProjectDataset } from './types';

export function DatasetForm({
  projectId,
  initial,
  connectors,
  onClose,
  onSaved,
}: {
  projectId: string;
  initial?: ProjectDataset;
  connectors: Connector[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [localFile, setLocalFile] = useState<FileSystemFileHandle | null>(null);
  const [source, setSource] = useState(initial?.source || {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const focus = useRef<HTMLInputElement>(null);
  const close = () => {
    if (!busy) onClose();
  };
  useModalFocus(true, close, focus);
  return (
    <div
      className="editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Configura Dataset"
    >
      <form
        className="editor-panel canvas-dialog etl-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          const form = new FormData(event.currentTarget);
          const body = {
            name: form.get('name'),
            description: form.get('description'),
            source,
          };
          try {
            if (initial)
              await api(`/project-datasets/${initial.id}`, {
                method: 'PUT',
                body: JSON.stringify(body),
              });
            else if (
              isBrowserConnector(
                connectors.find((c) => c.id === source.connectorId),
              )
            ) {
              if (!localFile)
                throw new Error(
                  'Scegli un file dalla cartella del connettore.',
                );
              await sendLocalFile(
                `/projects/${projectId}/datasets/local`,
                'configuration',
                body,
                await localFile.getFile(),
              );
            } else await post(`/projects/${projectId}/datasets`, body);
            onSaved();
          } catch (failure) {
            setError(String(failure));
          } finally {
            setBusy(false);
          }
        }}
      >
        <header>
          <h2>{initial ? 'Modifica Dataset' : 'Nuovo Dataset'}</h2>
          <button type="button" onClick={close} disabled={busy}>
            Annulla
          </button>
        </header>
        <div className="canvas-dialog-body">
          <fieldset disabled={busy}>
            <label>
              Nome
              <input
                name="name"
                ref={focus}
                required
                minLength={3}
                defaultValue={initial?.name}
              />
            </label>
            <label>
              Descrizione
              <textarea
                name="description"
                defaultValue={initial?.description}
              />
            </label>
            {initial?.origin !== 'etl' && (
              <SourceFields
                values={source}
                connectors={connectors}
                onChange={setSource}
                onFile={setLocalFile}
              />
            )}
          </fieldset>
          <p>
            {initial
              ? 'Le modifiche saranno applicate al prossimo aggiornamento manuale.'
              : 'La prima versione sarà estratta in background.'}
          </p>
          {error && <p role="alert">{error}</p>}
        </div>
        <footer>
          <button className="primary-action" disabled={busy}>
            {busy ? 'Salvataggio…' : 'Salva Dataset'}
          </button>
        </footer>
      </form>
    </div>
  );
}
