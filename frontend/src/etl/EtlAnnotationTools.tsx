import { DiagramCatalog } from '../knowledge/DiagramCatalog';
import type { useEtlAnnotations } from './useEtlAnnotations';
import type { useEtlDiagram } from './useEtlDiagram';
export function EtlAnnotationTools({
  annotations,
  state,
}: {
  annotations: ReturnType<typeof useEtlAnnotations>;
  state: ReturnType<typeof useEtlDiagram>;
}) {
  return (
    <>
      <DiagramCatalog
        label="Elementi annotazione ETL"
        color={annotations.color}
        setColor={annotations.changeColor}
        locked={annotations.locked}
        setLocked={(locked) => annotations.setTool(locked ? 'lock' : 'select')}
        tool={annotations.tool}
        setTool={annotations.setTool}
        add={annotations.add}
        selected={
          annotations.selected.size === 1
            ? [
                ...annotations.projected.shapes.slice(
                  0,
                  annotations.value.shapes.length,
                ),
                ...annotations.projected.connections,
              ].find((item) => annotations.selected.has(item.id))
            : undefined
        }
        definition={annotations.projected}
        updateShape={annotations.shape}
        updateConnection={annotations.connection}
        inspector={
          <AnnotationAssociation annotations={annotations} state={state} />
        }
      />
      <div className="diagram-history">
        <button
          type="button"
          disabled={!annotations.interactive || !annotations.history.canUndo}
          onClick={annotations.history.undo}
        >
          Annulla
        </button>
        <button
          type="button"
          disabled={!annotations.interactive || !annotations.history.canRedo}
          onClick={annotations.history.redo}
        >
          Ripeti
        </button>
        <button
          type="button"
          disabled={!annotations.interactive || !annotations.selected.size}
          onClick={annotations.remove}
        >
          Elimina annotazioni
        </button>
      </div>
    </>
  );
}

function AnnotationAssociation({
  annotations,
  state,
}: {
  annotations: ReturnType<typeof useEtlAnnotations>;
  state: ReturnType<typeof useEtlDiagram>;
}) {
  const shape = annotations.value.shapes.find((item) =>
    annotations.selected.has(item.id),
  );
  if (!shape) return null;
  return (
    <label>
      Associazione al nodo
      <select
        aria-label="Associazione al nodo"
        value={shape.association?.nodeId || ''}
        onChange={(event) =>
          annotations.associate(shape.id, event.target.value)
        }
      >
        <option value="">Libera</option>
        {state.definition.nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {node.label || node.operation}
          </option>
        ))}
      </select>
    </label>
  );
}
