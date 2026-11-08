import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { textTarget } from './geometry';
import {
  elementsInRect,
  selectionRect,
  translateSelection,
} from './selectionGeometry';
import type { Definition, Point } from './types';
import type { useDiagramCanvas } from './useDiagramCanvas';

type CanvasState = ReturnType<typeof useDiagramCanvas>;
type Rect = ReturnType<typeof selectionRect>;
type Gesture = {
  initial: Definition;
  selected: Set<string>;
  origin: Point;
  screen: Point;
  bounds: DOMRect;
  drag: boolean;
  additive: boolean;
  moved: boolean;
};
export function useDiagramSelection(state: CanvasState) {
  const [rectangle, setRectangle] = useState<Rect | null>(null);
  const cleanup = useRef<() => void>(() => {});
  const space = useSpacePan(cleanup);
  const suppressClick = useRef(false);
  function onMouseDownCapture(event: MouseEvent) {
    const gesture = prepareGesture(event, state, space.current);
    if (!gesture) return;
    event.stopPropagation();
    event.preventDefault();
    suppressClick.current = false;
    const move = (next: globalThis.MouseEvent) =>
      moveGesture(gesture, next, state, setRectangle);
    const finish = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', finish);
      finishGesture(gesture, state);
      suppressClick.current = gesture.moved || gesture.additive;
      setRectangle(null);
      cleanup.current = () => {};
    };
    cleanup.current = finish;
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', finish);
  }
  return {
    rectangle,
    onMouseDownCapture,
    onClickCapture: (event: MouseEvent) => {
      if (suppressClick.current) {
        event.stopPropagation();
        suppressClick.current = false;
      }
    },
  };
}
function useSpacePan(cleanup: { current: () => void }) {
  const space = useRef(false);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.code === 'Space') space.current = event.type === 'keydown';
    };
    const blur = () => {
      space.current = false;
      cleanup.current();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    return () => {
      cleanup.current();
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', blur);
    };
  }, [cleanup]);
  return space;
}
function prepareGesture(
  event: MouseEvent,
  state: CanvasState,
  space: boolean,
): Gesture | null {
  if (
    !state.interactive ||
    event.button !== 0 ||
    space ||
    textTarget(event.target)
  )
    return null;
  const target = event.target as Element;
  if (
    target.closest(
      '.connection-handle, .react-flow__resize-control, .nodrag, button',
    )
  )
    return null;
  const id = target
    .closest('.react-flow__node, .react-flow__edge')
    ?.getAttribute('data-id');
  const additive = event.shiftKey || event.ctrlKey || event.metaKey;
  const drag = !!id && state.selected.has(id) && !additive;
  if (!drag && !target.classList.contains('react-flow__pane')) return null;
  const screen = { x: event.clientX, y: event.clientY };
  return {
    initial: state.history.current(),
    selected: new Set(state.selected),
    origin: state.flow.screenToFlowPosition(screen),
    screen,
    bounds: state.canvas.current!.getBoundingClientRect(),
    drag,
    additive,
    moved: false,
  };
}
function moveGesture(
  gesture: Gesture,
  event: globalThis.MouseEvent,
  state: CanvasState,
  setRectangle: (rect: Rect) => void,
) {
  const { screen, origin, initial, selected, bounds } = gesture;
  if (
    !gesture.moved &&
    Math.hypot(event.clientX - screen.x, event.clientY - screen.y) < 3
  )
    return;
  if (!gesture.moved && gesture.drag) state.history.begin();
  gesture.moved = true;
  const point = state.flow.screenToFlowPosition({
    x: event.clientX,
    y: event.clientY,
  });
  if (gesture.drag) {
    state.history.change(
      translateSelection(initial, selected, {
        x: point.x - origin.x,
        y: point.y - origin.y,
      }),
    );
    return;
  }
  setRectangle(
    selectionRect(
      { x: screen.x - bounds.left, y: screen.y - bounds.top },
      { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
    ),
  );
  const hits = elementsInRect(initial, selectionRect(origin, point));
  state.setSelected(new Set([...(gesture.additive ? selected : []), ...hits]));
}
function finishGesture(gesture: Gesture, state: CanvasState) {
  if (gesture.drag && gesture.moved) state.history.end();
  if (!gesture.drag && !gesture.moved && !gesture.additive)
    state.setSelected(new Set());
}
