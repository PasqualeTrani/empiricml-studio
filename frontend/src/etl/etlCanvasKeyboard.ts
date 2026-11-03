import type { KeyboardEvent } from 'react';
import type { useEtlDiagram } from './useEtlDiagram';
import type { useEtlAnnotations } from './useEtlAnnotations';
import type { Point } from '../knowledge/types';

const OFFSETS: Record<string, Point> = {
  ArrowLeft: { x: -24, y: 0 },
  ArrowRight: { x: 24, y: 0 },
  ArrowUp: { x: 0, y: -24 },
  ArrowDown: { x: 0, y: 24 },
};
type DiagramState = ReturnType<typeof useEtlDiagram>;

export function etlCanvasKeyboard(
  event: KeyboardEvent,
  state: DiagramState,
  annotations: ReturnType<typeof useEtlAnnotations>,
  annotationMode: boolean,
) {
  if (event.key === 'Escape') {
    state.setContextMenu(null);
    if (state.dragging) {
      event.preventDefault();
      event.stopPropagation();
      state.cancelDrag();
      return;
    }
  }
  const target = event.target as HTMLElement;
  if (
    target.closest('input, textarea, select, [contenteditable="true"]') ||
    state.readOnly
  )
    return;
  if (annotationMode) {
    if (annotations.interactive && target.closest('.react-flow__node-etl'))
      moveWithKeyboard(event, state);
    annotations.keyDown(event);
  } else {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      state.removeNode(state.selected);
    }
    moveWithKeyboard(event, state);
  }
}

function moveWithKeyboard(event: KeyboardEvent, state: DiagramState) {
  const offset = OFFSETS[event.key];
  if (!event.altKey || !offset) return;
  event.preventDefault();
  event.stopPropagation();
  if (state.isFlowOrigin(state.selected))
    state.moveFlow(state.selected, offset);
  else state.moveNode(state.selected, offset.x + offset.y < 0 ? -1 : 1);
}
