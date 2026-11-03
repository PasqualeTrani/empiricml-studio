import { ReactNode } from 'react';
import { useDraggable, useDroppable, useDragOperation } from '@dnd-kit/react';
import { useCardActivation } from '../hooks/useCardActivation';
import { PipelineStep } from '../types/empiric';
import { CatalogKind, catalogTitles } from './CanvasCatalog';
import { useExperimentTooltip } from './ExperimentTooltip';
import { ExperimentIcon } from './ExperimentIcon';

export function CanvasSlot({
  kind,
  children,
  onAdd,
  disabled = false,
  count = 0,
}: {
  kind: CatalogKind;
  children?: ReactNode;
  onAdd: () => void;
  disabled?: boolean;
  count?: number;
}) {
  return (
    <section
      className={`canvas-slot slot-${kind}`}
      aria-label={catalogTitles[kind]}
    >
      <header>
        <h3>{catalogTitles[kind]}</h3>
        <span className="section-count">{count} configurati</span>
      </header>
      <div className="section-items">{children}</div>
      {!count && kind !== 'target' && (
        <p className="sheet-empty">Nessun elemento</p>
      )}
      {!disabled && (
        <button
          type="button"
          className="canvas-add"
          aria-label={`Aggiungi ${catalogTitles[kind]}`}
          onClick={onAdd}
        >
          + Aggiungi
        </button>
      )}
    </section>
  );
}

export function SheetNode({
  id,
  kind,
  index,
  name,
  detail,
  error,
  onEdit,
  children,
}: {
  id: string;
  kind: CatalogKind;
  index: number;
  name: string;
  detail?: string;
  error?: string;
  onEdit: () => void;
  children?: ReactNode;
}) {
  const activate = useCardActivation(onEdit);
  const tooltip = useExperimentTooltip(detail || name);
  const data = { kind, nodeId: id, index };
  const drag = useDraggable({
    id: `${kind}-${id}`,
    type: `reorder-${kind}`,
    data,
    disabled: kind === 'target',
  });
  const drop = useDroppable({
    id: `destination-${kind}-${id}`,
    accept: `reorder-${kind}`,
    data,
    disabled: kind === 'target',
  });
  const { source } = useDragOperation();
  const destination = drop.isDropTarget && source?.data.nodeId !== id;
  return (
    <div
      ref={drop.ref}
      className={
        destination
          ? `drop-target insert-${Number(source?.data.index) < index ? 'after' : 'before'}`
          : ''
      }
    >
      <article
        ref={kind === 'target' ? undefined : drag.ref}
        className={`canvas-node ${kind === 'transformer' ? 'transformer-node' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={kind === 'transformer' ? `${index + 1}. ${name}` : name}
        {...activate}
        {...tooltip.props}
      >
        {kind !== 'feature' && <ExperimentIcon name={name} size={64} />}
        <strong>
          {kind === 'transformer' ? `${index + 1}. ${name}` : name}
        </strong>

        {error && <p role="alert">{error}</p>}
        {children}
      </article>
      {tooltip.tooltip}
    </div>
  );
}

export function TransformerNode({
  step,
  index,
  error,
  status,
  onEdit,
}: {
  step: PipelineStep;
  index: number;
  error?: string;
  status?: string;
  onEdit: () => void;
}) {
  return (
    <SheetNode
      id={step.id}
      kind="transformer"
      index={index}
      name={step.transformer}
      onEdit={onEdit}
      error={error}
      detail={`${error ? 'Da correggere' : status || 'Configurato'} · ${JSON.stringify(step.parameters)}`}
    />
  );
}
