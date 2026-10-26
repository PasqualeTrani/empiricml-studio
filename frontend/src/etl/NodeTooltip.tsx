import { useStore } from '@xyflow/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export function NodeTooltip({
  position,
  nodeWidth,
  label,
  children,
}: {
  position: { x: number; y: number };
  nodeWidth: number;
  label: string;
  children: ReactNode;
}) {
  const transform = useStore((state) => state.transform);
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 300, height: 160 });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: entry.target.getBoundingClientRect().width,
        height: entry.target.getBoundingClientRect().height,
      }),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const [panX, panY, zoom] = transform;
  const x = position.x * zoom + panX;
  const right = x + nodeWidth * zoom + 12;
  const left = right + size.width < width ? right : x - size.width - 12;
  const top = position.y * zoom + panY;
  return (
    <div
      ref={ref}
      role="tooltip"
      aria-label={label}
      className="etl-node-tooltip"
      style={{
        left: Math.max(8, Math.min(left, width - size.width - 8)),
        top: Math.max(8, Math.min(top, height - size.height - 8)),
      }}
    >
      {children}
    </div>
  );
}
