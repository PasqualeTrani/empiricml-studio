import { textTarget } from '../knowledge/geometry';
import type { Color } from '../knowledge/types';
import { remove, type AnnotationActionContext } from './annotationActions';
export function keyDown(
  event: React.KeyboardEvent,
  context: AnnotationActionContext,
) {
  const { interactive, history } = context;
  if (!interactive || textTarget(event.target)) return;
  if (['Delete', 'Backspace'].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    remove(context);
  }
  if (
    (event.ctrlKey || event.metaKey) &&
    ['z', 'y'].includes(event.key.toLowerCase())
  ) {
    event.preventDefault();
    event.stopPropagation();
    if (event.shiftKey || event.key.toLowerCase() === 'y') history.redo();
    else history.undo();
  }
}
export function changeColor(
  nextColor: Color,
  context: AnnotationActionContext,
) {
  const { setColor, current, history, selected } = context;
  setColor(nextColor);
  const next = current();
  history.change({
    shapes: next.shapes.map((item) =>
      selected.has(item.id) ? { ...item, color: nextColor } : item,
    ),
    connections: next.connections.map((item) =>
      selected.has(item.id) ? { ...item, color: nextColor } : item,
    ),
  });
}
