import { applyNodeChanges } from '@xyflow/react';
import { type DragEvent } from 'react';
import { ETL_DRAG_MIME } from './EtlCatalog';
import { connectNodes, withResolvedOutput } from './etlGraphHelpers';

import type { NodeChange } from '@xyflow/react';
import type { GraphNode } from './EtlGraphNode';
import type { useEtlDiagram } from './useEtlDiagram';
export function changeEtlNodes(
  changes: NodeChange<GraphNode>[],
  {
    setGeometry,
    nodes,
    definition,
    onChange,
  }: Pick<
    ReturnType<typeof useEtlDiagram>,
    'setGeometry' | 'nodes' | 'definition' | 'onChange'
  >,
) {
  // React Flow needs measured dimensions and empty change batches to finish fitView.
  // Keep this transient geometry out of the persisted graph.
  setGeometry((current) => measureEtlNodes(changes, current));
  const updated = applyNodeChanges(changes, nodes);
  if (
    changes.some(
      (change) => change.type === 'position' || change.type === 'remove',
    )
  ) {
    const ids = new Set(updated.map((node) => node.id));
    onChange(
      withResolvedOutput({
        ...definition,
        nodes: definition.nodes
          .filter((node) => ids.has(node.id))
          .map((node) => ({
            ...node,
            position: updated.find((item) => item.id === node.id)!.position,
          })),
        edges: definition.edges.filter(
          (edge) => ids.has(edge.source) && ids.has(edge.target),
        ),
      }),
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

export function connectEtlNodes(
  connection: import('@xyflow/react').Connection,
  {
    definition,
    setEdgeHandles,
    onChange,
  }: Pick<
    ReturnType<typeof useEtlDiagram>,
    'definition' | 'setEdgeHandles' | 'onChange'
  >,
) {
  if (!connection.source || !connection.target) return;
  const next = connectNodes(definition, connection.source, connection.target);
  const created = next.edges.find(
    (edge) =>
      edge.source === connection.source &&
      edge.target === connection.target &&
      !definition.edges.some((old) => old.id === edge.id),
  );
  if (created) {
    setEdgeHandles((current) => ({
      ...current,
      [created.id]: {
        sourceHandle: connection.sourceHandle,
        targetHandle: connection.targetHandle,
      },
    }));
  }
  onChange(next);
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
