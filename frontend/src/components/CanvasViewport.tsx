import { ReactNode } from 'react';

export function CanvasViewport({ children }: { children: ReactNode }) {
  return (
    <div className="canvas-workarea">
      <div
        className="canvas-viewport"
        aria-label="Canvas esperimento"
        tabIndex={0}
      >
        <div className="canvas-content">{children}</div>
      </div>
    </div>
  );
}
