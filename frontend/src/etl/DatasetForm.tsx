import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, post } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import {
  cancelledPicker,
  isBrowserConnector,
  refreshProjectDataset,
  sendLocalFile,
} from './localFiles';
import { SourceFields } from './SourceFields';
import type { Connector, Etl, ProjectDataset } from './types';

export function DatasetForm({
  projectId,
  initial,
  connectors,
  onClose,
  onSaved,
  onRefreshed,
  onOpenEtl,
}: {
  projectId: string;
  initial?: ProjectDataset;
  connectors: Connector[];
  onClose: () => void;
  onSaved: () => void;
  onRefreshed?: () => void;
  onOpenEtl?: (etl: Etl) => void;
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

  const activeOperation = ['queued', 'running'].includes(
    initial?.operation?.status || '',
  );

  const { handleRefresh, handleOpenEtl } = datasetActions({
    initial,
    busy,
    activeOperation,
    connectors,
    onRefreshed,
    onOpenEtl,
    setBusy,
    setError,
  });

  return (
    <div
      className="editor-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Configura Dataset"
    >
      <form
        className="editor-panel canvas-dialog etl-form relative w-full max-w-2xl card border-ink-600 shadow-2xl animate-slide-up max-h-[90vh] flex flex-col"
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
            await saveDataset({
              initial,
              connectors,
              source,
              localFile,
              projectId,
              body,
            });
            onSaved();
          } catch (failure) {
            setError(String(failure));
          } finally {
            setBusy(false);
          }
        }}
      >
        <header className="flex items-start justify-between px-6 py-4 border-b border-ink-700">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {initial ? 'Modifica Dataset' : 'Nuovo Dataset'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {initial
                ? 'Configurazione e anteprima del dataset'
                : 'Costruisci un dataset da una connessione'}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Chiudi"
            className="text-slate-400 hover:text-slate-200 p-1 rounded-md hover:bg-ink-700 transition"
          >
            <X size={18} />
          </button>
        </header>
        <div className="canvas-dialog-body px-6 py-5 overflow-y-auto flex-1 space-y-5">
          <fieldset disabled={busy} className="space-y-4">
            <label className="block text-sm font-medium text-slate-300">
              Nome
              <input
                name="name"
                ref={focus}
                required
                minLength={3}
                defaultValue={initial?.name}
                className="input mt-1.5"
              />
            </label>
            <label className="block text-sm font-medium text-slate-300">
              Descrizione
              <textarea
                name="description"
                defaultValue={initial?.description}
                className="input mt-1.5 resize-none"
                rows={2}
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
          <p className="text-xs text-slate-400">
            {initial
              ? 'Le modifiche saranno applicate al prossimo aggiornamento manuale.'
              : 'La prima versione sarà estratta in background.'}
          </p>
          {error && (
            <p role="alert" className="text-xs text-error">
              {error}
            </p>
          )}
          <DatasetPreview initial={initial} />
        </div>
        <footer className="flex items-center justify-end gap-2 px-6 py-4 border-t border-ink-700 bg-ink-900/50 rounded-b-xl">
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="btn-secondary"
          >
            Annulla
          </button>
          {initial && initial.origin === 'connector' && (
            <button
              type="button"
              disabled={busy || activeOperation}
              onClick={() => void handleRefresh()}
              className="btn-secondary"
            >
              Aggiorna
            </button>
          )}
          {initial && initial.origin === 'etl' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleOpenEtl()}
              className="btn-secondary"
            >
              Apri ETL
            </button>
          )}
          <button className="btn-primary primary-action" disabled={busy}>
            {busy ? 'Salvataggio…' : 'Salva Dataset'}
          </button>
        </footer>
      </form>
    </div>
  );
}

function DatasetPreview({ initial }: { initial?: ProjectDataset }) {
  const version = initial?.currentVersion;
  return (
    <>
      {initial && (
        <div className="pt-4 border-t border-ink-700 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">
              Anteprima (prime 20 righe)
            </h3>
            {version && (
              <span className="text-xs text-slate-400">
                {version.rows} righe · {version.columns.length} colonne
              </span>
            )}
          </div>
          {version ? (
            <div className="dataset-preview-scroll">
              <table>
                <thead>
                  <tr>
                    {version.columns.map((c) => (
                      <th key={c.name}>{c.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {version.preview.map((row, i) => (
                    <tr key={i}>
                      {version.columns.map((c) => (
                        <td key={c.name}>{String(row[c.name] ?? 'null')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Nessuna versione pronta.</p>
          )}
        </div>
      )}
    </>
  );
}

async function saveDataset({
  initial,
  connectors,
  source,
  localFile,
  projectId,
  body,
}: {
  initial?: ProjectDataset;
  connectors: Connector[];
  source: Record<string, unknown>;
  localFile: FileSystemFileHandle | null;
  projectId: string;
  body: {
    name: FormDataEntryValue | null;
    description: FormDataEntryValue | null;
    source: Record<string, unknown>;
  };
}) {
  if (initial)
    await api(`/project-datasets/${initial.id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  else if (
    isBrowserConnector(connectors.find((c) => c.id === source.connectorId))
  ) {
    if (!localFile)
      throw new Error('Scegli un file dalla cartella del connettore.');
    await sendLocalFile(
      `/projects/${projectId}/datasets/local`,
      'configuration',
      body,
      await localFile.getFile(),
    );
  } else await post(`/projects/${projectId}/datasets`, body);
}

function datasetActions({
  initial,
  busy,
  activeOperation,
  connectors,
  onRefreshed,
  onOpenEtl,
  setBusy,
  setError,
}: {
  initial?: ProjectDataset;
  busy: boolean;
  activeOperation: boolean;
  connectors: Connector[];
  onRefreshed?: () => void;
  onOpenEtl?: (etl: Etl) => void;
  setBusy: (value: boolean) => void;
  setError: (value: string) => void;
}) {
  async function handleRefresh() {
    if (!initial || busy || activeOperation) return;
    setBusy(true);
    setError('');
    try {
      await refreshProjectDataset(initial, connectors);
      onRefreshed?.();
    } catch (failure) {
      if (!cancelledPicker(failure)) setError(String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenEtl() {
    if (!initial || busy) return;
    setBusy(true);
    setError('');
    try {
      const etl = await api<Etl>(`/etls/${initial.source.etlId}`);
      onOpenEtl?.(etl);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return { handleRefresh, handleOpenEtl };
}
