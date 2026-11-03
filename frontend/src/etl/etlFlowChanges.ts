import { type DragEvent } from 'react';
import { ETL_DRAG_MIME } from './EtlCatalog';

import type { NodeChange } from '@xyflow/react';
import type { GraphNode } from './EtlGraphNode';
import type { useEtlDiagram } from './useEtlDiagram';
export function changeEtlNodes(
  changes: NodeChange<GraphNode>[],
  {
    setGeometry,
    updateDrag,
    nodes,
  }: Pick<
    ReturnType<typeof useEtlDiagram>,
    'setGeometry' | 'updateDrag' | 'nodes'
  >,
) {
  // Keep measurements and dragging local; only a completed gesture changes the saved definition.
  setGeometry((current) => measureEtlNodes(changes, current));
  for (const change of changes) {
    if (change.type !== 'position' || !change.dragging || !change.position)
      continue;
    const node = nodes.find((item) => item.id === change.id);
    if (node) updateDrag({ ...node, position: change.position });
  }
}
function measureEtlNodes(
  changes: NodeChange<GraphNode>[],
  current: ReturnType<typeof useEtlDiagram>['geometry'],
) {
  const next = { ...current };
  for (const change of changes) {
    if (change.type === 'dimensions' && change.dimensions)
      next[change.id] = change.dimensions;
    if (change.type === 'remove') delete next[change.id];
  }
  return next;
}

export function dropEtlOperation(
  event: DragEvent<HTMLDivElement>,
  {
    flow,
    onAddOperation,
  }: Pick<ReturnType<typeof useEtlDiagram>, 'flow' | 'onAddOperation'>,
) {
  event.preventDefault();
  const operation =
    event.dataTransfer.getData(ETL_DRAG_MIME) ||
    event.dataTransfer.getData('text/plain');
  if (!operation || !onAddOperation) return;
  const position = flow
    ? flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    : undefined;
  onAddOperation(operation, position);
}
