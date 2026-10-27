import { useEffect } from 'react';
import type { useEtlDiagram } from './useEtlDiagram';
export function useEtlDeleteKeyboard({
  selected,
  selectedEdge,
  definition,
  removeNode,
  removeEdge,
  setContextMenu,
}: Pick<
  ReturnType<typeof useEtlDiagram>,
  | 'selected'
  | 'selectedEdge'
  | 'definition'
  | 'removeNode'
  | 'removeEdge'
  | 'setContextMenu'
>) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setContextMenu(null);
        return;
      }
      if (!canDeleteFromKeyboard(event)) return;
      if (
        selectedEdge &&
        definition.edges.some((edge) => edge.id === selectedEdge)
      ) {
        event.preventDefault();
        removeEdge(selectedEdge);
      } else if (
        selected &&
        definition.nodes.some((node) => node.id === selected)
      ) {
        event.preventDefault();
        removeNode(selected);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });
}

function canDeleteFromKeyboard(event: KeyboardEvent) {
  if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
  if (document.querySelector('[role="dialog"]')) return false;
  const target = event.target as HTMLElement | null;
  if (
    target &&
    (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
      target.isContentEditable)
  ) {
    return false;
  }
  return true;
}
