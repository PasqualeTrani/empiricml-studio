import type { Pipeline } from '../pipelines/types';
import { flowNames } from './guidedDataflows';
import { preserveFlowOrigins } from './flowPositioning';
import { supportsGuidedFlows } from './guidedCompatibility';
import { Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { EtlCatalog } from './EtlCatalog';
import { EtlDiagram } from './EtlDiagram';
import { NodePanel } from './NodePanel';
import { CanvasDialog } from '../components/CanvasDialog';
import { DataflowPicker } from './DataflowPicker';
import { availableFlows, withGuidedOutput } from './guidedDataflows';
import {
  useNodeInsertion,
  confirmNode,
  proposalSchema,
} from './useNodeInsertion';
import { useNodeDeletion } from './NodeDeletion';
import type {
  EtlDefinition,
  EtlNode,
  EtlOperation,
  EtlSchemas,
  ProjectDataset,
} from './types';

export function EtlWorkspace({
  definition,
  onChange,
  catalog,
  datasets,
  pipelines = [],
  schemas,
  selected,
  onSelect,
  previewNodeId,
  children,
  annotations = true,
}: {
  definition: EtlDefinition;
  onChange: (definition: EtlDefinition) => void;
  catalog: EtlOperation[];
  datasets: ProjectDataset[];
  pipelines?: Pipeline[];
  schemas: EtlSchemas['nodes'];
  selected: string;
  onSelect: (id: string) => void;
  previewNodeId?: string;
  children?: React.ReactNode;
  annotations?: boolean;
}) {
  const [annotationMode, setAnnotationMode] = useState(false);
  const [annotationTools, setAnnotationTools] = useState<HTMLDivElement | null>(
    null,
  );
  const displayedLayout = useRef(definition);
  const compatible = supportsGuidedFlows(definition);
  const flows = compatible ? availableFlows(definition) : [];
  const insertion = useNodeInsertion(definition, catalog, flows);
  const { editing, choosing, notice } = insertion;
  const deletion = useNodeDeletion(definition, change);
  function change(next: EtlDefinition) {
    if (!compatible) return;
    onChange(
      withGuidedOutput(preserveFlowOrigins(displayedLayout.current, next)),
    );
    if (selected && !next.nodes.some((node) => node.id === selected))
      onSelect('');
  }
  function confirm(node: EtlNode) {
    if (!editing) return;
    change(confirmNode(definition, node, editing.edges));
    onSelect(node.id);
    insertion.close();
  }
  return (
    <ReactFlowProvider>
      <div className="etl-workspace">
        <section className="etl-canvas-section">
          <header className="etl-actions">{children}</header>
          {!compatible && (
            <p role="status">
              Questa definizione precedente usa collegamenti non compatibili con
              i dataflow guidati. Modalità consultazione: grafo e posizioni
              originali conservati.
            </p>
          )}
          <div className="etl-tools-row">
            <div className="etl-catalog-slot">
              <fieldset
                disabled={!compatible}
                inert={annotationMode}
                aria-hidden={annotationMode}
                className="etl-catalog-fieldset"
              >
                <EtlCatalog catalog={catalog} onAdd={insertion.add} />
              </fieldset>
              <div
                ref={setAnnotationTools}
                className="etl-annotation-tools"
                hidden={!annotationMode}
              />
            </div>
            {annotations && (
              <button
                type="button"
                className="etl-annotation-toggle"
                aria-label="Annotazioni"
                aria-pressed={annotationMode}
                disabled={!compatible}
                onClick={() => setAnnotationMode(!annotationMode)}
                title={
                  annotationMode ? 'Torna alle trasformazioni' : 'Annotazioni'
                }
              >
                <Pencil size={24} />
              </button>
            )}
          </div>
          <EtlDiagram
            annotationMode={annotationMode}
            definition={definition}
            catalog={catalog}
            datasets={datasets}
            pipelines={pipelines}
            schemas={schemas}
            selected={selected}
            onSelect={onSelect}
            previewNodeId={previewNodeId}
            annotationTools={annotationTools}
            onLayout={(layout) => {
              displayedLayout.current = layout;
            }}
            readOnly={!compatible}
            onRemoveNode={annotationMode ? undefined : deletion.remove}
            onAddOperation={
              compatible && !annotationMode ? insertion.add : undefined
            }
            onChange={change}
            onAnnotationsChange={(annotations) => {
              if (compatible) onChange({ ...definition, annotations });
            }}
            onEditNode={
              compatible && !annotationMode ? insertion.edit : undefined
            }
          />
        </section>
      </div>
      {choosing && (
        <DataflowPicker
          flows={flows}
          operation={choosing.operation}
          onClose={insertion.close}
          onConfirm={insertion.choose}
        />
      )}
      {notice && (
        <CanvasDialog title="Dataflow" onClose={insertion.close}>
          <p role="alert">{notice}</p>
        </CanvasDialog>
      )}
      {deletion.dialog}
      {editing && (
        <NodePanel
          key={editing.node.id}
          node={editing.node}
          pipelines={pipelines}
          inputLabels={Object.fromEntries(
            [...definition.edges, ...editing.edges].map((edge) => [
              edge.id,
              flowNames(definition)[edge.source],
            ]),
          )}
          catalog={catalog}
          datasets={datasets}
          schema={proposalSchema(definition, editing, schemas)}
          onClose={insertion.close}
          onConfirm={confirm}
        />
      )}
    </ReactFlowProvider>
  );
}
