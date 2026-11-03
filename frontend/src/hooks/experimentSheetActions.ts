import { DragEndEvent } from '@dnd-kit/react';
import { CatalogKind, PipelineEditor } from '../components/CanvasCatalog';
import { CanvasEditing } from '../components/CanvasConfiguration';

export function pendingSheetAddition(
  editor: PipelineEditor,
  kind: CatalogKind,
  name: string,
): CanvasEditing | null {
  if (kind === 'model') return pendingAlgorithm(editor, name);
  if (kind === 'target') return { kind, name, mode: 'add' };
  if (kind === 'transformer' && name !== 'Identity')
    return { kind: 'step', step: newStep(editor, name) };
  return null;
}
function pendingAlgorithm(
  editor: PipelineEditor,
  name: string,
): CanvasEditing | null {
  if (name !== 'Baseline native') return { kind: 'model', name };
  return editor.config.algorithms.some((a) => a.kind === 'baseline')
    ? null
    : { kind: 'baseline' };
}
export function reordered<T>(items: T[], from: number, to: number) {
  if (
    from < 0 ||
    from >= items.length ||
    to < 0 ||
    to >= items.length ||
    from === to
  )
    return;
  const result = [...items];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}
interface SheetDragActions {
  add: (kind: CatalogKind, name: string) => void;
  groups: Record<
    string,
    { ids: string[]; move: (from: number, to: number) => void }
  >;
}
export function dropOnSheet(event: DragEndEvent, actions: SheetDragActions) {
  if (event.canceled || !releasedInsideSheet(event)) return;
  const { source, target } = event.operation;
  if (!source || !target) return;
  if (source.data.catalog && target.data.sheet)
    actions.add(source.data.kind, source.data.name);
  if (
    !source.data.nodeId ||
    !target.data.nodeId ||
    source.data.kind !== target.data.kind
  )
    return;
  const group = actions.groups[source.data.kind];
  group?.move(
    group.ids.indexOf(source.data.nodeId),
    group.ids.indexOf(target.data.nodeId),
  );
}
function newStep(editor: PipelineEditor, name: string) {
  const transformer = editor.catalog?.transformers.find(
    (item) => item.name === name,
  );
  const parameters = Object.fromEntries(
    (transformer?.parameters || [])
      .filter((parameter) =>
        ['features', 'feature_pairs'].includes(parameter.name),
      )
      .map((parameter) => [parameter.name, []]),
  );
  return { id: crypto.randomUUID(), transformer: name, parameters };
}

// Collision detection can retain an overlapping card after the pointer leaves its group.
// Keyboard drops use the library's destination; pointer drops must also be inside
// the visible sheet and the destination group at release.
function releasedInsideSheet(event: DragEndEvent) {
  if (!(event.nativeEvent instanceof MouseEvent)) return true;
  const element = event.operation.target?.element;
  if (!element) return false;
  const selectors = event.operation.source?.data.catalog
    ? ['.canvas-viewport']
    : ['.canvas-slot', '.canvas-viewport'];
  return selectors.every((selector) =>
    containsRelease(element.closest(selector), event.nativeEvent as MouseEvent),
  );
}
function containsRelease(element: Element | null, event: MouseEvent) {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  return (
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom
  );
}
