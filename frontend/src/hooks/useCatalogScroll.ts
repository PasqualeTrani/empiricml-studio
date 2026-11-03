import { useCallback, useEffect, useRef, useState } from 'react';

// Move to item boundaries, including variable-width feature names, without wrapping.
export function useCatalogScroll(
  revision: string,
  paused: boolean,
  count: number,
) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const [edges, setEdges] = useState({ before: false, after: false });
  const stop = useCallback(() => {
    clearInterval(timer.current);
    timer.current = undefined;
  }, []);
  const measure = useCallback(() => setEdges(catalogEdges(ref.current)), []);
  const step = useCallback(
    (direction: number) => {
      const element = ref.current;
      if (!element) return;
      const maximum = Math.max(0, element.scrollWidth - element.clientWidth);
      const position = nextCatalogPosition(element, direction, maximum);
      element.scrollLeft = position;
      if (position === 0 || position === maximum) stop();
      measure();
    },
    [measure, stop],
  );
  const start = (direction: number) => {
    stop();
    if (!paused) timer.current = setInterval(() => step(direction), 350);
  };
  useEffect(() => {
    stop();
    if (ref.current) ref.current.scrollLeft = 0;
    measure();
    const observer = new ResizeObserver(measure);
    if (ref.current) observer.observe(ref.current);
    return () => {
      stop();
      observer.disconnect();
    };
  }, [revision, count, stop, measure]);
  useEffect(() => {
    if (paused) stop();
  }, [paused, stop]);
  return { ref, ...edges, step, start, stop, measure };
}

function nextCatalogPosition(
  element: HTMLDivElement,
  direction: number,
  maximum: number,
) {
  const offsets = Array.from(
    element.children,
    (child) => (child as HTMLElement).offsetLeft,
  );
  const next =
    direction > 0
      ? offsets.find((x) => x > element.scrollLeft + 1)
      : offsets.reverse().find((x) => x < element.scrollLeft - 1);
  return Math.max(0, Math.min(maximum, next ?? (direction > 0 ? maximum : 0)));
}

function catalogEdges(element: HTMLDivElement | null) {
  if (!element) return { before: false, after: false };
  return {
    before: element.scrollLeft > 1,
    after: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
  };
}
