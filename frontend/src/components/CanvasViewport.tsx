import { ReactNode, useRef, useState } from 'react';

export function CanvasViewport({ children }: { children: ReactNode }) {
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const pan = useRef<{ x: number; y: number } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const resetScroll = () => {
    if (!viewport.current) return;
    viewport.current.scrollTop = 0;
    viewport.current.scrollLeft = 0;
  };
  const reset = () => {
    resetScroll();
    setZoom(1);
    setPosition({ x: 0, y: 0 });
  };
  const fit = () => {
    if (!viewport.current || !content.current) return;
    resetScroll();
    setZoom(
      Math.max(
        0.5,
        Math.min(
          2,
          (viewport.current.clientWidth - 48) / content.current.offsetWidth,
          (viewport.current.clientHeight - 48) / content.current.offsetHeight,
        ),
      ),
    );
    setPosition({ x: 0, y: 0 });
  };
  return (
    <div className="canvas-workarea">
      <details className="canvas-view">
        <summary>Vista</summary>
        <div className="canvas-toolbar" aria-label="Vista canvas">
          <button
            type="button"
            aria-label="Riduci zoom"
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
          >
            −
          </button>
          <button type="button" aria-label="Ripristina vista" onClick={reset}>
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Aumenta zoom"
            onClick={() => setZoom((z) => Math.min(2, z + 0.25))}
          >
            +
          </button>
          <button type="button" onClick={fit}>
            Adatta alla vista
          </button>
        </div>
      </details>
      <div
        ref={viewport}
        className="canvas-viewport"
        aria-label="Canvas esperimento"
        onPointerDown={(event) => {
          if (event.target !== event.currentTarget || event.button !== 0)
            return;
          pan.current = {
            x: event.clientX - position.x,
            y: event.clientY - position.y,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (pan.current)
            setPosition({
              x: event.clientX - pan.current.x,
              y: event.clientY - pan.current.y,
            });
        }}
        onPointerUp={() => {
          pan.current = null;
        }}
        onPointerCancel={() => {
          pan.current = null;
        }}
      >
        <div
          ref={content}
          className="canvas-content"
          style={{
            transform: `translate(${position.x}px, ${position.y}px) scale(${zoom})`,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
