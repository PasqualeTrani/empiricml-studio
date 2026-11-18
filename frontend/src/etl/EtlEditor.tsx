import type { Pipeline } from '../pipelines/types';
import { DatasetSettingsFields, defaultSettings } from './DatasetSettings';
import { resourceOperations } from '../hooks/resourceOperations';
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
  onAccepted,
}: {
  initial: Etl;
  onAccepted?: () => void;
}) {
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const versions = JSON.stringify([
    ...datasets.map((d) => [d.id, d.currentVersionId]),
    ...pipelines.map((p) => [p.id, p.latestSuccessfulRunId]),
  ]);
  const editor = useEtlEditor(initial, versions, (etl, job) => {
    const dataset = datasets.find(
      (item) => item.id === etl.outputDatasetId || item.source.etlId === etl.id,
    );
    if (dataset) resourceOperations.acceptEtl(etl, dataset, job);
    onAccepted?.();
  });
  const { etl, setEtl, setError } = editor;
  const schemas = useEtlSchemas(etl.id, etl.definition, versions);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [catalog, setCatalog] = useState<EtlOperation[]>([]);
  const [selected, setSelected] = useState(
    () => initial.definition.output || initial.definition.nodes[0]?.id || '',
  );

  useEtlSources(initial.projectId, {
    setCatalog,
    setDatasets,
    setPipelines,
    setError,
  });

  const node = etl.definition.nodes.find((item) => item.id === selected);
  const active = editor.runs.some((run) =>
    ['queued', 'running'].includes(run.status),
  );

  return (
    <div className="etl-editor">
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
      <details className="etl-form" inert={editor.busy}>
        <summary>Dataset prodotto: partizioni e schedulazione</summary>
        <DatasetSettingsFields
          managedBy={
            datasets.find((d) => d.id === etl.outputDatasetId)
              ?.scheduleOwnerName
          }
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
          pipelines={pipelines}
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
          preview={editor.preview?.data}
          stale={
            !!editor.preview &&
            (editor.preview.signature !== editor.signature ||
              (!!selected && editor.preview.nodeId !== selected))
          }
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
