import { DatasetSettingsFields, defaultSettings } from './DatasetSettings';
import { Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { EtlResults } from './EtlResults';
import { EtlWorkspace } from './EtlWorkspace';
import { useEtlSources } from './useEtlSources';
import './etl.css';
import { allNodesReachOutput, formatEtlError } from './etlGraphHelpers';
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
      <div>
        <button
          className="editor-back"
          aria-label={`Torna a ${projectName}`}
          title={`Torna a ${projectName}`}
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
          <Undo2 size={22} aria-hidden="true" />
        </button>
      </div>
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
      <details className="etl-form">
        <summary>Dataset prodotto: partizioni e schedulazione</summary>
        <DatasetSettingsFields
          value={
            etl.datasetSettings ||
            datasets.find((d) => d.source.etlId === etl.id)?.datasetSettings ||
            defaultSettings
          }
          locked={
            !!datasets.find((d) => d.source.etlId === etl.id)?.currentVersionId
          }
          onChange={(datasetSettings) => setEtl({ ...etl, datasetSettings })}
        />
      </details>
      {schemas.error && (
        <p role="alert">
          {formatEtlError(schemas.error, etl.definition.nodes)}
        </p>
      )}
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
          <h2>Diagramma ETL</h2>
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
