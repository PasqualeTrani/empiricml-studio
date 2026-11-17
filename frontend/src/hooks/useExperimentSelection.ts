import { useEffect, useState, type RefObject } from 'react';
import { hasOperationalModal } from './modalStack';
import type {
  CanvasController,
  ExperimentFlowNode,
} from '../components/experimentFlow';

export function useExperimentSelection(
  base: ExperimentFlowNode[],
  canvas: CanvasController,
  container: RefObject<HTMLDivElement | null>,
  blocked: boolean,
) {
  const [selected, select] = useState('');
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );
  const remove = (id: string) => {
    const node = base.find((item) => item.id === id);
    if (blocked || !node) return;
    canvas.remove(node.data.kind, node.data.componentId);
    select('');
    setMenu(null);
    container.current?.focus({ preventScroll: true });
  };
  return {
    selected,
    select,
    menu,
    setMenu,
    remove,
    openMenu: (id: string, x: number, y: number) => {
      if (blocked) return;
      select(id);
      setMenu({
        id,
        x: Math.max(8, Math.min(x, innerWidth - 180)),
        y: Math.max(8, Math.min(y, innerHeight - 60)),
      });
    },
  };
}
export function useExperimentShortcuts({
  blocked,
  cancel,
  remove,
  escapeActive,
}: {
  blocked: boolean;
  cancel: () => void;
  remove: () => void;
  escapeActive: boolean;
}) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (blocked || hasOperationalModal() || isTextField(event.target)) return;
      if (event.key === 'Escape' && escapeActive) {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      } else if (event.key === 'Delete') {
        event.preventDefault();
        remove();
      }
    };
    window.addEventListener('keydown', keydown, true);
    return () => window.removeEventListener('keydown', keydown, true);
  }, [blocked, cancel, remove, escapeActive]);
}
function isTextField(target: EventTarget | null) {
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable="true"]')
  );
}
