import { useRef, useState } from 'react';
import { api } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import type { Etl, ProjectDataset } from './types';

export function DatasetForm({
  initial,
  onClose,
  onOpenEtl,
  onOpenDatascript,
}: {
  initial: ProjectDataset;
  onClose: () => void;
  onOpenEtl?: (etl: Etl) => void;
  onOpenDatascript?: (id: string) => void;
}) {
  const focus = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState('');
  useModalFocus(true, onClose, focus);
  async function openEtl() {
    try {
      onOpenEtl?.(await api<Etl>(`/etls/${initial.source.etlId}`));
    } catch (failure) {
      setError(String(failure));
    }
  }
  return (
    <div
      className="editor-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80"
      role="dialog"
      aria-modal="true"
      aria-label="Dataset"
    >
      <section className="card canvas-dialog etl-form p-6 w-full max-w-4xl max-h-[90vh] overflow-auto space-y-4">
        <header className="flex justify-between">
          <h2>{initial.name}</h2>
          <button ref={focus} onClick={onClose}>
            Chiudi
          </button>
        </header>
        {initial.description && <p>{initial.description}</p>}
        {error && <p role="alert">{error}</p>}
        <DatasetPreview initial={initial} />
        {!!initial.source.datascriptId && (
          <button
            className="btn-secondary"
            onClick={() =>
              onOpenDatascript?.(String(initial.source.datascriptId))
            }
          >
            Apri Datascript
          </button>
        )}
        {!!initial.source.etlId && (
          <button className="btn-secondary" onClick={() => void openEtl()}>
            Apri ETL
          </button>
        )}
      </section>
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
              Anteprima (prime 5 righe)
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
                  {version.preview.slice(0, 5).map((row, i) => (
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
