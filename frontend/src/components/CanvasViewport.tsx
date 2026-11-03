import { ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/react';
export function CanvasViewport({ children }: { children: ReactNode }) {
  const { ref, isDropTarget } = useDroppable({
    id: 'experiment-sheet',
    accept: 'catalog',
    data: { sheet: true },
  });
  return (
    <div className="canvas-workarea">
      <div
        ref={ref}
        className={`canvas-viewport${isDropTarget ? ' sheet-drop-target' : ''}`}
        aria-label="Canvas esperimento"
        tabIndex={0}
      >
        <div className="canvas-content">{children}</div>
      </div>
    </div>
  );
}
