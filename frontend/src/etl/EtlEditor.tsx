import { useEffect, useState } from 'react';
import { api } from '../api';
import { EtlDiagram } from './EtlDiagram';
import { NodePanel } from './NodePanel';
import { EtlResults } from './EtlResults';
import { outputFilename, useEtlEditor } from './useEtlEditor';
import type { Connector, Etl, EtlOperation, SourceFile } from './types';
import './etl.css';

export function EtlEditor({
  initial,
  projectName,
  onClose,
}: {
  initial: Etl;
  projectName: string;
  onClose: () => void;
}) {
  const editor = useEtlEditor(initial);
  const { etl, setEtl, setError } = editor;
  const [catalog, setCatalog] = useState<EtlOperation[]>([]);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [operation, setOperation] = useState('extract');
  const [selected, setSelected] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<EtlOperation[]>('/etl-catalog', options),
      api<Connector[]>(`/projects/${initial.projectId}/connectors`, options),
      api<SourceFile[]>(`/projects/${initial.projectId}/source-files`, options),
    ])
      .then(([c, sources, uploads]) => {
        setCatalog(c);
        setConnectors(sources);
        setFiles(uploads);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    return () => controller.abort();
  }, [initial.projectId, setError]);
  const node = etl.definition.nodes.find((item) => item.id === selected);
  const active = editor.runs.some((run) =>
    ['queued', 'running'].includes(run.status),
  );
  const pendingPreview =
    !!editor.previewJob &&
    ['queued', 'running'].includes(editor.previewJob.job.status);
  function addNode() {
    const entry = catalog.find((item) => item.operation === operation);
    if (!entry) return;
    const id = crypto.randomUUID();
    setEtl({
      ...etl,
      definition: {
        ...etl.definition,
        nodes: [
          ...etl.definition.nodes,
          {
            id,
            operation,
            label: entry.label,
            parameters: Object.fromEntries(
              entry.fields.map((field) => [
                field.name,
                structuredClone(field.default),
              ]),
            ),
            position: {
              x: (etl.definition.nodes.length % 4) * 260,
              y: Math.floor(etl.definition.nodes.length / 4) * 160,
            },
          },
        ],
        output: id,
      },
    });
    setSelected(id);
  }
  return (
    <div className="etl-editor">
      <nav aria-label="Percorso ETL">
        <button
          disabled={editor.busy}
          onClick={() => {
            if (
              window.dispatchEvent(
                new Event('studio-before-navigate', { cancelable: true }),
              )
            )
              onClose();
          }}
        >
          {projectName}
        </button>
        <span> / ETL / {etl.name}</span>
      </nav>
      <h1>Crea il tuo ETL</h1>
      <p>
        Combina sorgenti e trasformazioni visuali per generare un dataset
        riutilizzabile.
      </p>
      <div className="etl-identity" inert={editor.busy}>
        <label>
          Nome ETL
          <input
            value={etl.name}
            minLength={3}
            onChange={(event) => setEtl({ ...etl, name: event.target.value })}
          />
        </label>
        <label>
          Descrizione (opzionale)
          <input
            value={etl.description}
            onChange={(event) =>
              setEtl({ ...etl, description: event.target.value })
            }
          />
        </label>
      </div>
      <p>
        File generato: <strong>{outputFilename(etl.name)}</strong>
      </p>
      {editor.error && <p role="alert">{editor.error}</p>}
      <div className="etl-workspace" inert={editor.busy}>
        <section className="etl-canvas-section">
          <header className="etl-actions">
            <h2>Diagramma ETL</h2>
            <label>
              Operazione
              <select
                value={operation}
                onChange={(event) => setOperation(event.target.value)}
              >
                {catalog.map((item) => (
                  <option key={item.operation} value={item.operation}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={addNode}>+ Aggiungi nodo</button>
          </header>
          <div className="etl-actions">
            <label>
              Nodo selezionato
              <select
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
              >
                <option value="">Seleziona un nodo</option>
                {etl.definition.nodes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label || item.operation} · {item.id.slice(0, 6)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Uscita Parquet
              <select
                value={etl.definition.output || ''}
                onChange={(event) =>
                  setEtl({
                    ...etl,
                    definition: {
                      ...etl.definition,
                      output: event.target.value || null,
                    },
                  })
                }
              >
                <option value="">Scegli uscita</option>
                {etl.definition.nodes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label || item.operation} · {item.id.slice(0, 6)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <EtlDiagram
            connectors={connectors}
            files={files}
            definition={etl.definition}
            catalog={catalog}
            selected={selected}
            onSelect={setSelected}
            onChange={(definition) => setEtl({ ...etl, definition })}
          />
        </section>
        {node && (
          <NodePanel
            key={node.id}
            node={node}
            definition={etl.definition}
            catalog={catalog}
            connectors={connectors}
            files={files}
            onChange={(definition) => setEtl({ ...etl, definition })}
          />
        )}
      </div>
      <EtlResults
        preview={editor.preview?.data}
        stale={
          !!editor.preview &&
          (editor.preview.signature !== editor.signature ||
            editor.preview.nodeId !== selected)
        }
        runs={editor.runs}
      />
      <footer className="etl-footer">
        <span role="status">
          {editor.dirty ? 'Modifiche non salvate' : 'Bozza salvata'}
          {pendingPreview && ' · Anteprima in elaborazione…'}
          {active && ' · ETL in esecuzione…'}
        </span>
        <button
          disabled={editor.busy || etl.name.length < 3}
          onClick={() => void editor.submit('save', selected)}
        >
          Salva bozza
        </button>
        <button
          disabled={editor.busy || !selected}
          onClick={() => void editor.submit('preview', selected)}
        >
          Anteprima
        </button>
        <button
          className="primary-action"
          disabled={editor.busy || active || !etl.definition.output}
          onClick={() => void editor.submit('run', selected)}
        >
          Esegui ETL
        </button>
      </footer>
    </div>
  );
}
