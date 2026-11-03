import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { flowGroups, moveFlow } from './flowPositioning';
import type { EtlDefinition } from './types';
import type { Point } from '../knowledge/types';
import type { GraphNode } from './EtlGraphNode';

export function useFlowTranslation({
  definition,
  savedDefinition,
  readOnly,
  onChange,
  setPositions,
}: {
  definition: EtlDefinition;
  savedDefinition: EtlDefinition;
  readOnly: boolean;
  onChange: (next: EtlDefinition) => void;
  setPositions: Dispatch<SetStateAction<Record<string, Point>>>;
}) {
  const gesture = useRef<{
    id: string;
    ids: string[];
    definition: EtlDefinition;
    saved: EtlDefinition;
  } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  function startDrag(node: Pick<GraphNode, 'id' | 'position'>) {
    if (readOnly) return;
    const group = flowGroups(definition).find((item) =>
      item.ids.includes(node.id),
    );
    if (!group) return;
    gesture.current = {
      id: node.id,
      ids: group.ids,
      definition,
      saved: savedDefinition,
    };
    setDragging(node.id);
  }
  function updateDrag(node: Pick<GraphNode, 'id' | 'position'>) {
    const snapshot = gesture.current;
    if (snapshot?.id !== node.id) return;
    const offset = translationDelta(snapshot.definition, node);
    setPositions(
      Object.fromEntries(
        snapshot.definition.nodes
          .filter((item) => snapshot.ids.includes(item.id))
          .map((item) => [
            item.id,
            { x: item.position.x + offset.x, y: item.position.y + offset.y },
          ]),
      ),
    );
  }
  function cancelDrag() {
    gesture.current = null;
    setDragging(null);
    setPositions({});
  }
  function finishDrag(node: Pick<GraphNode, 'id' | 'position'>) {
    const snapshot = gesture.current;
    if (snapshot?.id !== node.id) return;
    const offset = translationDelta(snapshot.definition, node);
    cancelDrag();
    const next = moveFlow(snapshot.saved, snapshot.definition, node.id, offset);
    if (!readOnly && next !== snapshot.saved) onChange(next);
  }
  function move(id: string, offset: Point) {
    if (!readOnly) onChange(moveFlow(savedDefinition, definition, id, offset));
  }
  return {
    dragging,
    startDrag,
    updateDrag,
    cancelDrag,
    finishDrag,
    move,
  };
}

function translationDelta(
  definition: EtlDefinition,
  node: Pick<GraphNode, 'id' | 'position'>,
) {
  const initial = definition.nodes.find(
    (item) => item.id === node.id,
  )!.position;
  return { x: node.position.x - initial.x, y: node.position.y - initial.y };
}
