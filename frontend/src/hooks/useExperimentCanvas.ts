import { useEffect, useState } from 'react';
import { CatalogKind, PipelineEditor } from '../components/CanvasCatalog';
import { CanvasEditing } from '../components/CanvasConfiguration';
import { pendingSheetAddition, reordered } from './experimentSheetActions';

export function useExperimentCanvas(editor: PipelineEditor) {
  const [catalog, setCatalog] = useState<CatalogKind | null>(null);
  const [editing, setEditing] = useState<CanvasEditing | null>(null);
  const { featureOrder, moveFeature } = useFeatureOrder(editor.config.features);
  const openCatalog = (kind: CatalogKind) => {
    setCatalog(kind);
  };
  const add = (kind: CatalogKind, name: string) => {
    if (editing) return;
    if (kind === 'feature')
      editor.change({
        features: [...new Set([...editor.config.features, name])],
      });
    else setEditing(pendingSheetAddition(editor, kind, name));
  };
  const move = (from: number, to: number) => {
    const steps = reordered(editor.config.steps, from, to);
    if (steps) editor.change({ steps });
  };
  const moveAlgorithm = (from: number, to: number) => {
    const algorithms = reordered(editor.config.algorithms, from, to);
    if (algorithms) editor.change({ algorithms });
  };
  const moveTarget = (from: number, to: number) => {
    const targetTransforms = reordered(
      editor.config.targetTransforms,
      from,
      to,
    );
    if (targetTransforms) editor.change({ targetTransforms });
  };
  const remove = (kind: CatalogKind, id: string) => {
    if (editor.busy || editing) return;
    removeComponent(editor, kind, id);
  };
  return {
    catalog,
    setCatalog,
    openCatalog,
    editing,
    setEditing,
    add,
    move,
    moveAlgorithm,
    moveFeature,
    moveTarget,
    featureOrder,
    remove,
  };
}
function useFeatureOrder(features: string[]) {
  const [visualFeatures, setVisualFeatures] = useState<string[]>([]);
  useEffect(() => {
    setVisualFeatures((previous) =>
      previous.filter((name) => features.includes(name)),
    );
  }, [features]);
  const featureOrder = [
    ...visualFeatures.filter((name) => features.includes(name)),
    ...features.filter((name) => !visualFeatures.includes(name)),
  ];
  const moveFeature = (from: number, to: number) => {
    const next = reordered(featureOrder, from, to);
    if (next) setVisualFeatures(next);
  };
  return { featureOrder, moveFeature };
}

function removeComponent(
  editor: PipelineEditor,
  kind: CatalogKind,
  id: string,
) {
  if (kind === 'transformer')
    editor.change({
      steps: editor.config.steps.filter((step) => step.id !== id),
    });
  if (kind === 'model')
    editor.change({
      algorithms: editor.config.algorithms.filter(
        (algorithm) => algorithm.id !== id,
      ),
    });
  if (kind === 'feature')
    editor.change({
      features: editor.config.features.filter((name) => name !== id),
    });
  if (kind === 'target')
    editor.change({
      targetTransforms: editor.config.targetTransforms.filter(
        (name) => (name ?? 'original') !== id,
      ),
    });
}
