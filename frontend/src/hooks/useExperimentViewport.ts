import { useEffect, useRef, useState, type RefObject } from 'react';
import { useReactFlow, type NodeChange, type XYPosition } from '@xyflow/react';
import type { ExperimentFlowNode } from '../components/experimentFlow';

export function useExperimentViewport(
  base: ExperimentFlowNode[],
  container: RefObject<HTMLDivElement | null>,
  paused: boolean,
  positions: Record<string, XYPosition> = {},
) {
  const flow = useReactFlow<ExperimentFlowNode>();
  const [geometry, setGeometry] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [resize, setResize] = useState(0);
  const fitted = useRef('');
  const signature = JSON.stringify(
    base.map((node) => [node.id, node.position]),
  );
  useEffect(() => {
    const observer = new ResizeObserver(() => setResize((value) => value + 1));
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, [container]);
  useEffect(() => {
    if (paused) return;
    const key = `${signature}:${resize}:${JSON.stringify(geometry)}`;
    if (fitted.current === key) return;
    const frame = requestAnimationFrame(() => {
      fitted.current = key;
      void flow.fitView({ padding: 0.15, maxZoom: 1, duration: 180 });
    });
    return () => cancelAnimationFrame(frame);
  }, [signature, resize, paused, flow, geometry]);
  return {
    flow,
    nodes: base.map((node) => ({
      ...node,
      position: positions[node.id] || node.position,
      measured: geometry[node.id],
    })),
    onNodesChange: (changes: NodeChange<ExperimentFlowNode>[]) =>
      setGeometry((previous) => updatedGeometry(previous, changes)),
  };
}
function updatedGeometry(
  previous: Record<string, { width: number; height: number }>,
  changes: NodeChange<ExperimentFlowNode>[],
) {
  let next = previous;
  for (const change of changes) {
    if (change.type !== 'dimensions' || !change.dimensions) continue;
    const old = previous[change.id];
    if (
      old?.width !== change.dimensions.width ||
      old?.height !== change.dimensions.height
    )
      next = { ...next, [change.id]: change.dimensions };
  }
  return next;
}
