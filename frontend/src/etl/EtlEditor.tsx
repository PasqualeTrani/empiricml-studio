import { useRef, useState } from 'react';
import { EtlResults } from './EtlResults';
import { EtlWorkspace } from './EtlWorkspace';
import { useEtlSources } from './useEtlSources';
import './etl.css';
import { allNodesReachOutput, nodeDisplayName } from './etlGraphHelpers';
import type { Etl, EtlNode, EtlOperation, ProjectDataset } from './types';
import { useEtlEditor } from './useEtlEditor';
import { useEtlSchemas } from './useEtlSchemas';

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

  useEtlSources(initial.projectId, { setCatalog, setDatasets, setError });

  const node = etl.definition.nodes.find((item) => item.id === selected);
  const active = editor.runs.some((run) =>
    ['queued', 'running'].includes(run.status),
  );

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
      <div inert={editor.busy}>
        <EtlWorkspace
          definition={etl.definition}
          catalog={catalog}
          datasets={datasets}
          schemas={schemas.nodes}
          selected={selected}
          onSelect={setSelected}
          previewNodeId={editor.preview?.nodeId}
          onChange={(definition) => setEtl({ ...etl, definition })}
        >
          <header className="etl-actions">
            <h2>Diagramma ETL</h2>
            <EtlPipelineSummary definition={etl.definition} />
          </header>
        </EtlWorkspace>
      </div>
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
      <EtlEditorFooter
        editor={editor}
        schemas={schemas}
        selected={selected}
        node={node}
        active={active}
        resultsRef={resultsRef}
      />
    </div>
  );
}

function EtlEditorFooter({
  editor,
  schemas,
  selected,
  node,
  active,
  resultsRef,
}: {
  editor: ReturnType<typeof useEtlEditor>;
  schemas: ReturnType<typeof useEtlSchemas>;
  selected: string;
  node?: EtlNode;
  active: boolean;
  resultsRef: import('react').RefObject<HTMLDivElement | null>;
}) {
  const { etl, previewLoading: pendingPreview } = editor;
  return (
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
  );
}

function EtlPipelineSummary({ definition }: { definition: Etl['definition'] }) {
  const outputNode = definition.nodes.find(
    (item) => item.id === definition.output,
  );
  const sourceCount = definition.nodes.filter(
    (item) => item.operation === 'extract',
  ).length;
  const transformCount = definition.nodes.length - sourceCount;
  return (
    <span className="etl-pipeline-summary">
      {sourceCount} {sourceCount === 1 ? 'sorgente dati' : 'sorgenti dati'} →{' '}
      {transformCount}{' '}
      {transformCount === 1 ? 'trasformazione' : 'trasformazioni'} →{' '}
      {outputNode
        ? `1 dataset generato (${nodeDisplayName(outputNode)})`
        : 'nessun dataset in uscita'}
    </span>
  );
}
