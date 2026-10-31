import { applyNodeChanges } from '@xyflow/react';
import { type DragEvent } from 'react';
import { ETL_DRAG_MIME } from './EtlCatalog';

import type { NodeChange } from '@xyflow/react';
import type { GraphNode } from './EtlGraphNode';
import type { useEtlDiagram } from './useEtlDiagram';
export function changeEtlNodes(
  changes: NodeChange<GraphNode>[],
  {
    setGeometry,
    setPositions,
    nodes,
  }: Pick<
    ReturnType<typeof useEtlDiagram>,
    'setGeometry' | 'setPositions' | 'nodes'
  >,
) {
  // Keep measurements and dragging local; only a completed reorder changes the graph.
  setGeometry((current) => measureEtlNodes(changes, current));
  const updated = applyNodeChanges(changes, nodes);
  if (changes.some((change) => change.type === 'position' && change.dragging)) {
    setPositions(
      Object.fromEntries(updated.map((node) => [node.id, node.position])),
    );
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
