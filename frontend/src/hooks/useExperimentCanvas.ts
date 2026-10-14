import { useState } from 'react';
import { DragEndEvent } from '@dnd-kit/react';
import { CatalogKind, PipelineEditor } from '../components/CanvasCatalog';
import { CanvasEditing } from '../components/CanvasConfiguration';

export function useExperimentCanvas(editor: PipelineEditor) {
  const [catalog, setCatalog] = useState<CatalogKind | null>(null);
  const [catalogVisible, setCatalogVisible] = useState(true);
  const [catalogQuery, setCatalogQuery] = useState('');
  const openCatalog = (kind: CatalogKind) => {
    if (kind !== catalog) setCatalogQuery('');
    setCatalog(kind);
    setCatalogVisible(true);
  };
  const [editing, setEditing] = useState<CanvasEditing | null>(null);
  const add = (kind: CatalogKind, name: string) => {
    const { config, change } = editor;
    if (kind === 'model') setEditing({ kind, name });
    if (kind === 'target')
      change({
        targetTransforms: [
          ...new Set([
            ...config.targetTransforms,
            name === 'Nessuna trasformazione' ? null : name,
          ]),
        ],
      });
    if (kind === 'feature')
      change({ features: [...new Set([...config.features, name])] });
    if (kind === 'transformer') {
      setEditing({
        kind: 'step',
        step: newStep(editor, name),
      });
    }
  };
  const move = (from: number, to: number) => reorderSteps(editor, from, to);
  const drop = (event: DragEndEvent) =>
    handleDrop(event, { editor, move, add });
  return {
    catalog,
    setCatalog,
    openCatalog,
    catalogVisible,
    setCatalogVisible,
    catalogQuery,
    setCatalogQuery,
    editing,
    setEditing,
    add,
    move,
    drop,
  };
}

function handleDrop(
  event: DragEndEvent,
  canvas: {
    editor: PipelineEditor;
    move: (from: number, to: number) => void;
    add: (kind: CatalogKind, name: string) => void;
  },
) {
  if (event.canceled) return;
  const { source, target } = event.operation;
  if (!source || !target) return;
  if (source.data.stepId && target.data.stepId) {
    const steps = canvas.editor.config.steps;
    canvas.move(
      steps.findIndex((s) => s.id === source.data.stepId),
      steps.findIndex((s) => s.id === target.data.stepId),
    );
  } else if (source.data.kind === target.data.kind)
    canvas.add(source.data.kind, source.data.name);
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

function reorderSteps(editor: PipelineEditor, from: number, to: number) {
  const steps = [...editor.config.steps];
  if (
    from < 0 ||
    from >= steps.length ||
    to < 0 ||
    to >= steps.length ||
    from === to
  )
    return;
  const [step] = steps.splice(from, 1);
  steps.splice(to, 0, step);
  editor.change({ steps });
}
