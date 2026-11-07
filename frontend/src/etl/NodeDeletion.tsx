import { useState } from 'react';
import { CanvasDialog } from '../components/CanvasDialog';
import { nodeDisplayName } from './etlGraphHelpers';
import {
  deleteFlowNode,
  dependentNodes,
  isTransform,
  isMerge,
} from './guidedDataflows';
import type { EtlDefinition } from './types';

export function useNodeDeletion(
  definition: EtlDefinition,
  change: (next: EtlDefinition) => void,
) {
  const [deleting, setDeleting] = useState<string | null>(null);
  function remove(id: string) {
    const node = definition.nodes.find((item) => item.id === id);
    if (!node) return;
    if (
      isMerge(node, definition) ||
      (!isTransform(node, definition) &&
        dependentNodes(definition, id).length > 1)
    )
      setDeleting(id);
    else change(deleteFlowNode(definition, id));
  }
  return {
    remove,
    dialog: deleting && (
      <CanvasDialog
        title="Elimina nodi dipendenti"
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          change(deleteFlowNode(definition, deleting));
          setDeleting(null);
        }}
      >
        <p>Verranno eliminati questi nodi e i relativi collegamenti:</p>
        <ul>
          {dependentNodes(definition, deleting).map((id) => (
            <li key={id}>
              {nodeDisplayName(definition.nodes.find((node) => node.id === id))}
            </li>
          ))}
        </ul>
      </CanvasDialog>
    ),
  };
}
