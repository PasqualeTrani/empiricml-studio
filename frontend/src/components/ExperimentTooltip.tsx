import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type ExperimentTooltipRow = {
  label: string;
  value: string;
};

export type ExperimentTooltipData = {
  title: string;
  category: string;
  error?: string;
  rows: ExperimentTooltipRow[];
};

export type TooltipContent = string | ExperimentTooltipData;

export function useExperimentTooltip(content: TooltipContent) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const active = typeof content === 'string' ? !!content : !!content.title;
  return {
    props: {
      'aria-describedby': anchor && active ? id : undefined,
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
      anchor && active ? (
        <ExperimentTooltip anchor={anchor} id={id} content={content} />
      ) : null,
  };
}

function ExperimentTooltip({
  anchor,
  id,
  content,
}: {
  anchor: HTMLElement;
  id: string;
  content: TooltipContent;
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
  }, [anchor, content]);
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      id={id}
      className="experiment-tooltip"
      style={position}
    >
      <TooltipBody content={content} />
    </div>,
    document.body,
  );
}

function TooltipBody({ content }: { content: TooltipContent }) {
  if (typeof content === 'string') return <>{content}</>;
  return (
    <div className="experiment-tooltip-card">
      <div className="experiment-tooltip-header">
        <strong>{content.title}</strong>
        <span className="experiment-tooltip-badge">{content.category}</span>
      </div>
      {content.error && (
        <p className="experiment-tooltip-error">{content.error}</p>
      )}
      {!!content.rows.length && (
        <dl className="experiment-tooltip-list">
          {content.rows.map((row) => (
            <div key={row.label} className="experiment-tooltip-row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
