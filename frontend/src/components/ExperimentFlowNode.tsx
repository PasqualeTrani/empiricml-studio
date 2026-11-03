import { createContext, useContext, type KeyboardEvent } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { ExperimentIcon } from './ExperimentIcon';
import { experimentLabel } from './experimentLabels';
import { useExperimentTooltip } from './ExperimentTooltip';
import type { ExperimentFlowNode as FlowNode } from './experimentFlow';

type Interaction = {
  selected: string;
  dragging: string;
  destination: string;
  select: (id: string) => void;
  keyboard: (id: string, key: string) => boolean;
  menu: (id: string, x: number, y: number) => void;
};
export const ExperimentInteraction = createContext<Interaction>({
  selected: '',
  dragging: '',
  destination: '',
  select: () => {},
  keyboard: () => false,
  menu: () => {},
});

export function ExperimentFlowNode({ id, data }: NodeProps<FlowNode>) {
  const interaction = useContext(ExperimentInteraction);
  const label =
    data.kind === 'feature' ? data.name : experimentLabel(data.name);
  const tooltip = useExperimentTooltip(
    [label, data.detail].filter(Boolean).join(' · '),
  );
  const classes = ['canvas-node', `slot-${data.kind}`];
  if (data.kind === 'transformer') classes.push('transformer-node');
  if (interaction.selected === id) classes.push('selected');
  if (interaction.destination === id) classes.push('reorder-destination');
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <article
        className={classes.join(' ')}
        role="button"
        tabIndex={0}
        aria-label={
          data.kind === 'transformer' ? `${data.index + 1}. ${label}` : label
        }
        aria-grabbed={interaction.dragging === id}
        {...tooltip.props}
        {...nodeEvents(id, data, interaction)}
      >
        <ComponentContent data={data} />
      </article>
      {data.kind === 'transformer' && <SequenceHandles />}
      {!interaction.dragging && tooltip.tooltip}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
}
function ComponentContent({ data }: { data: FlowNode['data'] }) {
  return (
    <>
      {data.kind === 'feature' ? (
        <strong>{data.name}</strong>
      ) : (
        <ExperimentIcon name={data.name} size={64} />
      )}
      {data.error && <p role="alert">{data.error}</p>}
    </>
  );
}
function nodeEvents(
  id: string,
  data: FlowNode['data'],
  interaction: Interaction,
) {
  return {
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      event.currentTarget.focus();
      interaction.select(id);
    },
    onDoubleClick: () => {
      if (!interaction.dragging) data.edit();
    },
    onContextMenu: (event: React.MouseEvent<HTMLElement>) => {
      event.preventDefault();
      interaction.menu(id, event.clientX, event.clientY);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) =>
      nodeKey(event, id, data.edit, interaction),
  };
}
function nodeKey(
  event: KeyboardEvent<HTMLElement>,
  id: string,
  edit: () => void,
  interaction: Interaction,
) {
  if (event.repeat) return;
  if (interaction.keyboard(id, event.key)) {
    event.preventDefault();
    event.stopPropagation();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    edit();
  } else if (
    event.key === 'ContextMenu' ||
    (event.shiftKey && event.key === 'F10')
  ) {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    interaction.menu(id, rect.left, rect.bottom);
  }
}

function SequenceHandles() {
  return (
    <>
      <Handle
        id="sequence-in"
        type="target"
        position={Position.Top}
        isConnectable={false}
      />
      <Handle
        id="sequence-out"
        type="source"
        position={Position.Bottom}
        isConnectable={false}
      />
    </>
  );
}
