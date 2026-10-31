import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  beginReorder,
  previewReorder,
  type ReorderGesture,
} from './dataflowReorder';
import { transformSegment, reorderTransform } from './guidedDataflows';
import type { GraphNode } from './EtlGraphNode';
import type { EtlDefinition } from './types';
import type { Point } from '../knowledge/types';
export function useEtlReorder({
  definition,
  savedDefinition,
  vertical,
  readOnly,
  onChange,
  setPositions,
}: {
  definition: EtlDefinition;
  savedDefinition: EtlDefinition;
  vertical: boolean;
  readOnly: boolean;
  onChange: (next: EtlDefinition) => void;
  setPositions: Dispatch<SetStateAction<Record<string, Point>>>;
}) {
  const gesture = useRef<ReorderGesture | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  function moveNode(id: string, direction: number) {
    if (readOnly) return;
    const segment = transformSegment(savedDefinition, id);
    const target = segment[segment.indexOf(id) + direction];
    if (target) onChange(reorderTransform(savedDefinition, id, target));
  }
  function startDrag(node: GraphNode) {
    if (readOnly) return;
    gesture.current = beginReorder(definition, node.id, vertical);
    setDragging(node.id);
  }
  function updateDrag(node: GraphNode) {
    if (gesture.current)
      setPositions(previewReorder(gesture.current, node.position).positions);
  }
  function cancelDrag() {
    gesture.current = null;
    setDragging(null);
    setPositions({});
  }
  function finishDrag(node: GraphNode) {
    const snapshot = gesture.current;
    cancelDrag();
    if (readOnly || !snapshot) return;
    const result = previewReorder(snapshot, node.position);
    if (result.valid && result.target !== node.id)
      onChange(reorderTransform(savedDefinition, node.id, result.target));
  }

  return { dragging, moveNode, startDrag, updateDrag, finishDrag, cancelDrag };
}
