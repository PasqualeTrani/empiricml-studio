import { useRef, useState } from 'react';
import type { XYPosition } from '@xyflow/react';
import {
  reorderDestination,
  type CanvasController,
  type ExperimentFlowNode,
} from '../components/experimentFlow';

type Gesture = { id: string; to: number | null; keyboard: boolean };
export function useExperimentReorder(
  base: ExperimentFlowNode[],
  canvas: CanvasController,
  blocked: boolean,
) {
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const current = useRef(gesture);
  const update = (next: Gesture | null) => {
    current.current = next;
    setGesture(next);
  };
  const cancel = () => update(null);
  const commit = () => {
    const active = current.current;
    const source = base.find((node) => node.id === active?.id);
    if (!blocked && source && active?.to != null) {
      const moves = {
        transformer: canvas.move,
        model: canvas.moveAlgorithm,
        feature: canvas.moveFeature,
        target: () => {},
      };
      moves[source.data.kind](source.data.index, active.to);
    }
    cancel();
  };
  return {
    gesture,
    destination: destinationId(base, gesture),
    cancel,
    commit,
    start: (node: ExperimentFlowNode, keyboard = false) =>
      update({ id: node.id, to: node.data.index, keyboard }),
    point: (position: XYPosition | null) => {
      const active = current.current;
      const node = base.find((item) => item.id === active?.id);
      if (active && node)
        update({
          ...active,
          to: position ? reorderDestination(base, node, position) : null,
        });
    },
    arrow: (key: string) => {
      const active = current.current;
      const node = base.find((item) => item.id === active?.id);
      if (!active?.keyboard || !node) return false;
      const count = base.filter(
        (item) => item.data.kind === node.data.kind,
      ).length;
      update({
        ...active,
        to: Math.max(
          0,
          Math.min(
            count - 1,
            (active.to ?? node.data.index) + (key === 'ArrowUp' ? -1 : 1),
          ),
        ),
      });
      return true;
    },
  };
}

function destinationId(base: ExperimentFlowNode[], gesture: Gesture | null) {
  const source = base.find((node) => node.id === gesture?.id);
  return source && gesture?.to != null
    ? base.find(
        (node) =>
          node.data.kind === source.data.kind && node.data.index === gesture.to,
      )?.id || ''
    : '';
}
