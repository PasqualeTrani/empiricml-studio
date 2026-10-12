import { ReactNode } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/react';
import { PipelineStep } from '../types/empiric';
import { CatalogKind, catalogTitles } from './CanvasCatalog';

export function CanvasSlot({
  kind,
  children,
  onAdd,
  disabled = false,
}: {
  kind: CatalogKind;
  children?: ReactNode;
  onAdd: () => void;
  disabled?: boolean;
}) {
  const { ref, isDropTarget } = useDroppable({
    id: `slot-${kind}`,
    accept: kind,
    disabled,
    data: { kind },
  });
  return (
    <section
      ref={ref}
      className={`canvas-slot ${isDropTarget ? 'drop-target' : ''}`}
      aria-label={catalogTitles[kind]}
    >
      <h3>{catalogTitles[kind]}</h3>
      {children}
      {!disabled && (
        <button
          type="button"
          className="canvas-add"
          aria-label={`Aggiungi ${catalogTitles[kind]}`}
          onClick={onAdd}
        >
          +
        </button>
      )}
    </section>
  );
}

export function TransformerNode({
  step,
  index,
  total,
  error,
  onEdit,
  onRemove,
  onMove,
}: {
  step: PipelineStep;
  index: number;
  total: number;
  error?: string;
  onEdit: () => void;
  onRemove: () => void;
  onMove: (offset: number) => void;
}) {
  const drag = useDraggable({
    id: step.id,
    type: 'step',
    data: { stepId: step.id },
  });
  const drop = useDroppable({
    id: `step-${step.id}`,
    accept: 'step',
    data: { stepId: step.id },
  });
  return (
    <div ref={drop.ref} className={drop.isDropTarget ? 'drop-target' : ''}>
      {index > 0 && (
        <div className="canvas-arrow" aria-hidden="true">
          ↓
        </div>
      )}
      <article
        ref={drag.ref}
        className="canvas-node"
        aria-label={`${index + 1}. ${step.transformer}`}
        onDoubleClick={onEdit}
      >
        <strong>
          {index + 1}. {step.transformer}
        </strong>
        <button
          type="button"
          ref={drag.handleRef}
          className="drag-handle"
          aria-label={`Trascina passaggio ${index + 1}`}
        >
          ⠿
        </button>
        <NodeActions onEdit={onEdit} onRemove={onRemove} />
        <button type="button" disabled={index === 0} onClick={() => onMove(-1)}>
          Sposta su
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(1)}
        >
          Sposta giù
        </button>
        {error && <p role="alert">{error}</p>}
      </article>
    </div>
  );
}
export function NodeActions({
  onEdit,
  onRemove,
}: {
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="node-actions">
      <button type="button" onClick={onEdit}>
        Modifica
      </button>
      <button type="button" onClick={onRemove}>
        Rimuovi
      </button>
    </div>
  );
}
