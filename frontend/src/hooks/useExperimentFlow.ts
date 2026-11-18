import { useRef } from 'react';
import type {
  CanvasController,
  ExperimentFlowNode,
} from '../components/experimentFlow';
import { useExperimentReorder } from './useExperimentReorder';
import {
  useExperimentSelection,
  useExperimentShortcuts,
} from './useExperimentSelection';
import { useExperimentViewport } from './useExperimentViewport';

export function useExperimentFlow(
  base: ExperimentFlowNode[],
  canvas: CanvasController,
  busy: boolean,
  readOnly = false,
) {
  const container = useRef<HTMLDivElement>(null);
  const blocked = busy || readOnly || !!canvas.editing;
  const reorder = useExperimentReorder(base, canvas, blocked);
  const selection = useExperimentSelection(base, canvas, container, blocked);
  const viewport = useExperimentViewport(
    base,
    container,
    !!reorder.gesture || busy || !!canvas.editing,
    reorder.positions,
  );
  useExperimentShortcuts({
    blocked,
    escapeActive: !!selection.menu || !!reorder.gesture,
    cancel: () => {
      if (selection.menu) {
        selection.setMenu(null);
        container.current?.focus();
      } else reorder.cancel();
    },
    remove: () => {
      selection.remove(selection.selected);
      reorder.cancel();
    },
  });
  return {
    ...viewport,
    ...selection,
    container,
    interaction: {
      selected: selection.selected,
      select: selection.select,
      dragging: reorder.gesture?.id || '',
      destination: reorder.destination,
      menu: selection.openMenu,
      keyboard: (id: string, key: string) => {
        const node = base.find((item) => item.id === id);
        return !blocked && !!node && keyboardReorder(node, key, reorder);
      },
    },
    start: (_event: unknown, node: ExperimentFlowNode) => {
      if (blocked) return;
      selection.select(node.id);
      selection.setMenu(null);
      reorder.start(node);
    },
    drag: (_event: MouseEvent | TouchEvent, node: ExperimentFlowNode) =>
      reorder.point(node.position),
    stop: (event: MouseEvent | TouchEvent, node: ExperimentFlowNode) => {
      if (insideViewport(event, container.current)) {
        reorder.point(node.position);
        reorder.commit();
      } else reorder.cancel();
    },
  };
}
function keyboardReorder(
  node: ExperimentFlowNode,
  key: string,
  reorder: ReturnType<typeof useExperimentReorder>,
) {
  if (key === 'Tab') {
    reorder.cancel();
    return false;
  }
  if (key === ' ' || (key === 'Enter' && reorder.gesture)) {
    if (reorder.gesture) reorder.commit();
    else reorder.start(node, true);
    return true;
  }
  return ['ArrowUp', 'ArrowDown'].includes(key) && reorder.arrow(key);
}
function insideViewport(
  event: MouseEvent | TouchEvent,
  element: HTMLElement | null,
) {
  if (!element || !('clientX' in event)) return false;
  const rect = element.getBoundingClientRect();
  return (
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom
  );
}
