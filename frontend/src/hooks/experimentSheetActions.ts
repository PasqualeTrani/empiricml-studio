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
