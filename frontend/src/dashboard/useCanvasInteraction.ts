import { useEffect, useRef, useState, type RefObject } from 'react';
import type { GridLayoutProps } from 'react-grid-layout';
import { applyLayout, canvasPoint, reorder } from './canvasGeometry';
import type { Page } from './types';

type Callback = NonNullable<GridLayoutProps['onDrag']>;
type Arguments = Parameters<Callback>;
interface GestureContext {
  initial: RefObject<Page | null>;
  canvas: RefObject<HTMLDivElement | null>;
}
function proposal(args: Arguments, context: GestureContext) {
  const [layout, , item, , event] = args;
  const page = context.initial.current,
    canvas = context.canvas.current;
  if (!page || !item || !canvas) return null;
  const mouse = event as MouseEvent;
  const point = canvasPoint(canvas.getBoundingClientRect(), page, {
    x: mouse.clientX,
    y: mouse.clientY,
  });
  return { page, item, layout, point };
}
function dragPage(proposed: NonNullable<ReturnType<typeof proposal>>) {
  const { page, item, point } = proposed;
  return point ? reorder(page, item.i, { x: item.x, y: item.y }, point) : null;
}
function showSiblings(args: Arguments, page: Page) {
  const [layout, , item, placeholder] = args;
  for (const entry of layout) {
    if (entry.i === item?.i) continue;
    const sibling = page.items.find((i) => i.id === entry.i);
    if (sibling) Object.assign(entry, sibling.layout);
  }
  const insertion = page.items.find((i) => i.id === item?.i);
  if (placeholder && insertion) Object.assign(placeholder, insertion.layout);
}
export function useCanvasInteraction(
  page: Page,
  canvas: RefObject<HTMLDivElement | null>,
  onChange: (page: Page) => void,
  onError: (message: string) => void,
) {
  const initial = useRef<Page | null>(null);
  const [active, setActive] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [preview, setPreview] = useState<Page | null>(null);
  const [invalid, setInvalid] = useState(false);
  function reset() {
    initial.current = null;
    setActive(false);
    setPreview(null);
    setInvalid(false);
    setEpoch((n) => n + 1);
  }
  useGestureCancellation(initial, reset);
  const context = { initial, canvas };
  const start: Callback = () => {
    initial.current = page;
    setActive(true);
    onError('');
  };
  const propose: Callback = (...args) => {
    const proposed = proposal(args, context);
    if (proposed) {
      const next = dragPage(proposed);
      setPreview(next);
      setInvalid(!next);
      // RGL owns the freely moving tile; update only its transient siblings and insertion marker.
      showSiblings(args, next || proposed.page);
    }
  };
  function finish(next: Page | null, inside: boolean) {
    if (next) onChange(next);
    else if (inside)
      onError(
        'Spazio insufficiente: abilita lo scorrimento verticale o aggiungi una pagina.',
      );
    reset();
  }
  const stop: Callback = (...args) => {
    const proposed = proposal(args, context);
    if (proposed) finish(dragPage(proposed), !!proposed.point);
  };
  const resizeStop: Callback = (...args) => {
    const proposed = proposal(args, context);
    if (proposed)
      finish(
        proposed.point ? applyLayout(proposed.page, proposed.layout) : null,
        !!proposed.point,
      );
  };
  return { active, epoch, preview, invalid, start, propose, stop, resizeStop };
}

function useGestureCancellation(
  initial: RefObject<Page | null>,
  reset: () => void,
) {
  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && initial.current) {
        event.preventDefault();
        event.stopPropagation();
        resetRef.current();
      }
    };
    window.addEventListener('keydown', cancel, true);
    return () => window.removeEventListener('keydown', cancel, true);
  }, [initial]);
}
