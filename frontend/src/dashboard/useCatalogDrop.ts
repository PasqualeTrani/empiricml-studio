import { useEffect, useState, type DragEvent, type RefObject } from 'react';
import { canvasPoint } from './canvasGeometry';
import { fits } from './model';
import { catalog, newItem, type Item, type Kind, type Page } from './types';
const MIME = 'application/x-dashboard-kind';
interface DropContext {
  page: Page;
  canvas: RefObject<HTMLDivElement | null>;
  editing: boolean;
  datasetId: string;
  onChange: (page: Page) => void;
  onSelect: (id: string) => void;
  onError: (message: string) => void;
}
export function useCatalogDrop(context: DropContext) {
  const { editing } = context;
  const [drop, setDrop] = useState<Item | null>(null);
  useEffect(() => {
    const clear = () => setDrop(null);
    window.addEventListener('dragend', clear);
    return () => window.removeEventListener('dragend', clear);
  }, []);
  const handlers = {
    onDragOver(event: DragEvent) {
      if (!editing || !event.dataTransfer.types.includes(MIME)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      const layout = position(event, context);
      setDrop(layout ? { ...newItem('bar', ''), layout } : null);
    },
    onDragLeave(event: DragEvent) {
      if (!event.currentTarget.contains(event.relatedTarget as Node))
        setDrop(null);
    },
    onDrop(event: DragEvent) {
      setDrop(null);
      insertDrop(event, context);
    },
  };
  return { drop, handlers };
}

function position(event: DragEvent, { canvas, page }: DropContext) {
  const point = canvasPoint(canvas.current!.getBoundingClientRect(), page, {
    x: event.clientX,
    y: event.clientY,
  });
  return point
    ? {
        x: Math.max(0, Math.min(16, Math.floor(point.x))),
        y: Math.max(0, Math.floor(point.y)),
        w: 8,
        h: 10,
      }
    : null;
}

function insertDrop(event: DragEvent, context: DropContext) {
  const { editing, page, datasetId, onChange, onSelect, onError } = context;
  if (!editing) return;
  const kind = event.dataTransfer.getData(MIME);
  if (!catalog.some(([key]) => key === kind)) return;
  event.preventDefault();
  event.stopPropagation();
  const layout = position(event, context);
  if (!layout) return;
  const item = { ...newItem(kind as Kind, datasetId), layout };
  if (!fits(page, item)) {
    onError('Spazio insufficiente nel punto indicato.');
    return;
  }
  onChange({ ...page, items: [...page.items, item] });
  onSelect(item.id);
}
