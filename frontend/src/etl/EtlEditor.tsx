import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { EtlCatalog } from './EtlCatalog';
import { EtlDiagram } from './EtlDiagram';
import { EtlResults } from './EtlResults';
import { NodePanel } from './NodePanel';
import {
  allNodesReachOutput,
  hasRequiredInputs,
  nextNodeLabel,
  nodeDisplayName,
  resolveOutputNode,
} from './etlGraphHelpers';
import { useEtlEditor } from './useEtlEditor';
import type { ProjectDataset, Etl, EtlNode, EtlOperation } from './types';
import { useEtlSchemas } from './useEtlSchemas';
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
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const versions = JSON.stringify(
    datasets.map((d) => [d.id, d.currentVersionId]),
  );
  const editor = useEtlEditor(initial, versions);
  const { etl, setEtl, setError } = editor;
  const schemas = useEtlSchemas(etl.id, etl.definition, versions);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [catalog, setCatalog] = useState<EtlOperation[]>([]);
  const [selected, setSelected] = useState(
    () => initial.definition.output || initial.definition.nodes[0]?.id || '',
  );
  const [editingNode, setEditingNode] = useState<EtlNode | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<EtlOperation[]>('/etl-catalog', options),
      api<ProjectDataset[]>(`/projects/${initial.projectId}/datasets`, options),
    ])
      .then(([c, sources]) => {
        setCatalog(c);
        setDatasets(sources);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    const timer = setInterval(() => {
      void api<ProjectDataset[]>(
        `/projects/${initial.projectId}/datasets`,
        options,
      )
        .then(setDatasets)
        .catch((failure) => {
          if (!controller.signal.aborted) setError(String(failure));
        });
    }, 1500);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [initial.projectId, setError]);

  const node = etl.definition.nodes.find((item) => item.id === selected);
  const outputNode = etl.definition.nodes.find(
    (item) => item.id === etl.definition.output,
  );
  const sourceCount = etl.definition.nodes.filter(
    (item) => item.operation === 'extract',
  ).length;
  const transformCount = etl.definition.nodes.length - sourceCount;
  const active = editor.runs.some((run) =>
    ['queued', 'running'].includes(run.status),
  );
  const pendingPreview = editor.previewLoading;

  function addNode(
    operationName: string,
    customPosition?: { x: number; y: number },
  ) {
    const entry = catalog.find((item) => item.operation === operationName);
    if (!entry) return;
    const added: EtlNode = {
      configured: false,
      id: crypto.randomUUID(),
      operation: operationName,
      label: nextNodeLabel(etl.definition.nodes, entry),
      parameters: Object.fromEntries(
        entry.fields.map((field) => [
          field.name,
          structuredClone(field.default),
        ]),
      ),
      position: customPosition
        ? {
            x: Math.round(customPosition.x),
            y: Math.round(customPosition.y),
          }
        : {
            x: (etl.definition.nodes.length % 4) * 260,
            y: Math.floor(etl.definition.nodes.length / 4) * 160,
          },
    };
    confirmNode(added);
  }

  function confirmNode(savedNode: EtlNode) {
    const exists = etl.definition.nodes.some(
      (item) => item.id === savedNode.id,
    );
    const nextNodes = exists
      ? etl.definition.nodes.map((item) =>
          item.id === savedNode.id ? savedNode : item,
        )
      : [...etl.definition.nodes, savedNode];
    setEtl({
      ...etl,
      definition: {
        ...etl.definition,
        nodes: nextNodes,
        output: resolveOutputNode(
          nextNodes,
          etl.definition.edges,
          etl.definition.output,
        ),
      },
    });
    setSelected(savedNode.id);
    setEditingNode(null);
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
      {schemas.error && <p role="alert">{schemas.error}</p>}
      {editor.error && <p role="alert">{editor.error}</p>}
      <div className="etl-workspace" inert={editor.busy}>
        <EtlCatalog catalog={catalog} onAdd={(op) => addNode(op)} />
        <section className="etl-canvas-section">
          <header className="etl-actions">
            <h2>Diagramma ETL</h2>
            <span className="etl-pipeline-summary">
              {sourceCount}{' '}
              {sourceCount === 1 ? 'sorgente dati' : 'sorgenti dati'} →{' '}
              {transformCount}{' '}
              {transformCount === 1 ? 'trasformazione' : 'trasformazioni'} →{' '}
              {outputNode
                ? `1 dataset generato (${nodeDisplayName(outputNode)})`
                : 'nessun dataset in uscita'}
            </span>
          </header>
          <EtlDiagram
            schemas={schemas.nodes}
            datasets={datasets}
            definition={etl.definition}
            catalog={catalog}
            selected={selected}
            previewNodeId={editor.preview?.nodeId}
            onSelect={setSelected}
            onAddOperation={addNode}
            onEditNode={(id) => {
              const target = etl.definition.nodes.find(
                (item) => item.id === id,
              );
              if (target) setEditingNode(target);
            }}
            onChange={(definition) => {
              setEtl({ ...etl, definition });
              if (
                selected &&
                !definition.nodes.some((item) => item.id === selected)
              ) {
                setSelected(definition.output || '');
              }
            }}
          />
        </section>
      </div>
      {editingNode && (
        <NodePanel
          key={editingNode.id}
          connected={hasRequiredInputs(editingNode, etl.definition.edges)}
          schema={schemas.nodes[editingNode.id]}
          node={editingNode}
          catalog={catalog}
          datasets={datasets}
          onClose={() => setEditingNode(null)}
          onConfirm={confirmNode}
        />
      )}
      <div ref={resultsRef}>
        <EtlResults
          loading={editor.previewLoading}
          error={editor.previewError}
          outputName={
            datasets.find((dataset) => dataset.source.etlId === etl.id)?.name
          }
          preview={editor.preview?.data}
          stale={
            !!editor.preview &&
            (editor.preview.signature !== editor.signature ||
              (!!selected && editor.preview.nodeId !== selected))
          }
          runs={editor.runs}
          nodes={etl.definition.nodes}
          previewNodeId={editor.preview?.nodeId || selected}
        />
      </div>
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
          disabled={editor.busy || !node || !schemas.nodes[node.id]?.output}
          onClick={() => {
            resultsRef.current?.scrollIntoView({
              behavior: 'instant',
              block: 'start',
            });
            void editor.submit('preview', selected);
          }}
        >
          Anteprima
        </button>
        <button
          className="primary-action"
          disabled={
            editor.busy ||
            active ||
            !allNodesReachOutput(etl.definition) ||
            etl.definition.nodes.some((item) => !schemas.nodes[item.id]?.output)
          }
          onClick={() => void editor.submit('run', selected)}
        >
          Esegui ETL
        </button>
      </footer>
    </div>
  );
}
