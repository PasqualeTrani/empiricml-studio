import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import { formatTimestamp } from '../components/formatTimestamp';
import type { DatasetVersion, ProjectDataset } from './types';

export function DatasetDetail({
  dataset,
  onClose,
}: {
  dataset: ProjectDataset;
  onClose: () => void;
}) {
  const focus = useRef<HTMLButtonElement>(null);
  useModalFocus(true, onClose, focus);
  const [versions, setVersions] = useState<DatasetVersion[]>([]);
  const [selected, setSelected] = useState(dataset.currentVersionId || '');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void api<DatasetVersion[]>(`/project-datasets/${dataset.id}/versions`, {
      signal: controller.signal,
    })
      .then(setVersions)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    return () => controller.abort();
  }, [dataset.id]);
  const version =
    versions.find((v) => v.id === selected) || dataset.currentVersion;
  return (
    <div
      className="editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Anteprima Dataset"
    >
      <section className="editor-panel canvas-dialog etl-form">
        <header>
          <h2>{dataset.name}</h2>
          <button ref={focus} onClick={onClose}>
            Chiudi
          </button>
        </header>
        <div className="canvas-dialog-body">
          <label>
            Storico versioni
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {formatTimestamp(v.createdAt)} · {v.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          {version ? (
            <>
              <p>
                {version.rows} righe · {version.columns.length} colonne
              </p>
              <a href={`/api/v1/datasets/${version.id}/download`}>
                Scarica Parquet
              </a>
              <h3>Schema</h3>
              <ul>
                {version.columns.map((c) => (
                  <li key={c.name}>
                    {c.name}: {c.type}
                  </li>
                ))}
              </ul>
              <h3>Anteprima (prime 20 righe)</h3>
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
            </>
          ) : (
            <p>Nessuna versione pronta.</p>
          )}
        </div>
      </section>
    </div>
  );
}
