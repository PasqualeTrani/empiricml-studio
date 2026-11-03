import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function useExperimentTooltip(text: string) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return {
    props: {
      'aria-describedby': anchor ? id : undefined,
      onPointerEnter: (event: React.PointerEvent<HTMLElement>) =>
        setAnchor(event.currentTarget),
      onPointerLeave: (event: React.PointerEvent<HTMLElement>) => {
        if (document.activeElement !== event.currentTarget) setAnchor(null);
      },
      onFocus: (event: React.FocusEvent<HTMLElement>) =>
        setAnchor(event.currentTarget),
      onBlur: () => setAnchor(null),
    },
    tooltip:
      anchor && text ? (
        <ExperimentTooltip anchor={anchor} id={id} text={text} />
      ) : null,
  };
}
function ExperimentTooltip({
  anchor,
  id,
  text,
}: {
  anchor: HTMLElement;
  id: string;
  text: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  useEffect(() => {
    const update = () => {
      const rect = anchor.getBoundingClientRect();
      const height = ref.current?.offsetHeight || 80;
      const width = ref.current?.offsetWidth || 280;
      const next = {
        left: Math.max(8, Math.min(rect.x, innerWidth - width - 8)),
        top: Math.max(
          8,
          rect.bottom + height + 8 < innerHeight
            ? rect.bottom + 8
            : rect.top - height - 8,
        ),
      };
      setPosition((previous) =>
        previous.left === next.left && previous.top === next.top
          ? previous
          : next,
      );
    };
    let frame = 0;
    const follow = () => {
      update();
      frame = requestAnimationFrame(follow);
    };
    follow();
    const observer = new ResizeObserver(update);
    observer.observe(anchor);
    if (ref.current) observer.observe(ref.current);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchor, text]);
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      id={id}
      className="experiment-tooltip"
      style={position}
    >
      {text}
    </div>,
    document.body,
  );
}
