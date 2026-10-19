import {
  Pencil,
  Trash2,
  ChevronUp,
  ChevronDown,
  CircleCheck as CheckCircle2,
} from 'lucide-react';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { useCardActivation } from '../hooks/useCardActivation';
import { useDraggable, useDroppable } from '@dnd-kit/react';
import { PipelineStep } from '../types/empiric';
import {
  CatalogKind,
  catalogTitles,
  CategoryIcon,
  categoryDescriptions,
} from './CanvasCatalog';

export function CanvasSlot({
  kind,
  children,
  onAdd,
  disabled = false,
  count = 0,
  populated = count > 0,
  revision = count,
  action,
}: {
  kind: CatalogKind;
  children?: ReactNode;
  onAdd: () => void;
  disabled?: boolean;
  count?: number;
  populated?: boolean;
  revision?: string | number;
  action?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(populated);
  const { ref, isDropTarget } = useDroppable({
    id: `slot-${kind}`,
    accept: kind,
    disabled,
    data: { kind },
  });
  const previous = useRef(revision);
  useEffect(() => {
    if (previous.current !== revision || isDropTarget) setExpanded(true);
    previous.current = revision;
  }, [revision, isDropTarget]);
  return (
    <section
      ref={ref}
      className={`canvas-slot slot-${kind} ${isDropTarget ? 'drop-target' : ''}`}
      aria-label={catalogTitles[kind]}
    >
      <span className="section-number" aria-hidden="true">
        {['transformer', 'feature', 'model', 'target'].indexOf(kind) + 1}
      </span>
      <div className="section-label">
        <CategoryIcon kind={kind} />
        <div>
          <h3>{catalogTitles[kind]}</h3>
          <small>{categoryDescriptions[kind]}</small>
        </div>
      </div>
      {action}
      <div className="section-items" hidden={!expanded}>
        {children}
      </div>
      {!disabled && (
        <button
          type="button"
          className="canvas-add"
          aria-label={`Aggiungi ${catalogTitles[kind]}`}
          onClick={() => {
            setExpanded(true);
            onAdd();
          }}
        >
          + Aggiungi
        </button>
      )}
      <span className="section-count">{count} configurati</span>
      {count > 0 && (
        <CheckCircle2
          size={16}
          aria-hidden="true"
          className="section-complete"
        />
      )}
      <button
        type="button"
        className="section-toggle"
        aria-label={`${expanded ? 'Comprimi' : 'Espandi'} ${catalogTitles[kind]}`}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <ChevronUp /> : <ChevronDown />}
      </button>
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
      <button
        type="button"
        aria-label="Modifica"
        title="Modifica"
        onClick={onEdit}
      >
        <Pencil size={16} />
      </button>
      <button
        type="button"
        aria-label="Rimuovi"
        title="Rimuovi"
        onClick={onRemove}
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
}
