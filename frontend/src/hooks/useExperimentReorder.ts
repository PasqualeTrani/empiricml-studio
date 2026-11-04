import { useRef, useState } from 'react';
import type { XYPosition } from '@xyflow/react';
import {
  previewExperimentPositions,
  reorderDestination,
  type CanvasController,
  type ExperimentFlowNode,
} from '../components/experimentFlow';

type Gesture = {
  id: string;
  to: number | null;
  keyboard: boolean;
  point: XYPosition | null;
};

export function useExperimentReorder(
  base: ExperimentFlowNode[],
  canvas: CanvasController,
  blocked: boolean,
) {
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const current = useRef(gesture);
  const cancelled = useRef(false);
  const update = (next: Gesture | null) => {
    current.current = next;
    setGesture(next);
  };
  const cancel = () => {
    cancelled.current = true;
    update(null);
  };
  const commit = () => {
    const active = current.current;
    const source = base.find((node) => node.id === active?.id);
    if (!cancelled.current && !blocked && source && active?.to != null)
      moveComponent(canvas, source.data.kind, source.data.index, active.to);
    update(null);
  };
  return {
    gesture,
    positions: previewExperimentPositions(base, gesture),
    destination: destinationId(base, gesture),
    cancel,
    commit,
    start: (node: ExperimentFlowNode, keyboard = false) => {
      cancelled.current = false;
      update({
        id: node.id,
        to: node.data.index,
        keyboard,
        point: keyboard ? null : node.position,
      });
    },
    point: (position: XYPosition | null) => {
      if (!cancelled.current)
        update(nextPointGesture(base, current.current, position));
    },
    arrow: (key: string) => {
      const next = nextArrowGesture(base, current.current, key);
      if (next) update(next);
      return !!next;
    },
  };
}

function moveComponent(
  canvas: CanvasController,
  kind: ExperimentFlowNode['data']['kind'],
  from: number,
  to: number,
) {
  const moves = {
    transformer: canvas.move,
    model: canvas.moveAlgorithm,
    feature: canvas.moveFeature,
    target: canvas.moveTarget,
  };
  moves[kind](from, to);
}

function nextPointGesture(
  base: ExperimentFlowNode[],
  active: Gesture | null,
  position: XYPosition | null,
): Gesture | null {
  const node = base.find((item) => item.id === active?.id);
  if (!active || !node) return active;
  return {
    ...active,
    point: position,
    to: position ? reorderDestination(base, node, position) : null,
  };
}

function nextArrowGesture(
  base: ExperimentFlowNode[],
  active: Gesture | null,
  key: string,
): Gesture | null {
  const node = base.find((item) => item.id === active?.id);
  if (!active?.keyboard || !node) return null;
  const count = base.filter((item) => item.data.kind === node.data.kind).length;
  return {
    ...active,
    to: Math.max(
      0,
      Math.min(
        count - 1,
        (active.to ?? node.data.index) + (key === 'ArrowUp' ? -1 : 1),
      ),
    ),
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
