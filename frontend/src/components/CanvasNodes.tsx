import { ReactNode } from 'react';
import { useCardActivation } from '../hooks/useCardActivation';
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
  error,
  onEdit,
}: {
  step: PipelineStep;
  index: number;
  error?: string;
  onEdit: () => void;
}) {
  const activate = useCardActivation(onEdit);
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
        className="canvas-node transformer-node"
        role="button"
        tabIndex={0}
        aria-label={`${index + 1}. ${step.transformer}`}
        {...activate}
      >
        <strong>
          {index + 1}. {step.transformer}
        </strong>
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
