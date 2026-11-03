import { useEffect, useState } from 'react';
import { DragEndEvent } from '@dnd-kit/react';
import { CatalogKind, PipelineEditor } from '../components/CanvasCatalog';
import { CanvasEditing } from '../components/CanvasConfiguration';
import {
  dropOnSheet,
  pendingSheetAddition,
  reordered,
} from './experimentSheetActions';

export function useExperimentCanvas(editor: PipelineEditor) {
  const [catalog, setCatalog] = useState<CatalogKind | null>(null);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [editing, setEditing] = useState<CanvasEditing | null>(null);
  const { featureOrder, moveFeature } = useFeatureOrder(editor.config.features);
  const openCatalog = (kind: CatalogKind) => {
    if (kind !== catalog) setCatalogQuery('');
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
  const drop = (event: DragEndEvent) =>
    dropOnSheet(event, {
      add,
      groups: {
        transformer: { ids: editor.config.steps.map((s) => s.id), move },
        model: {
          ids: editor.config.algorithms.map((a) => a.id),
          move: moveAlgorithm,
        },
        feature: { ids: featureOrder, move: moveFeature },
      },
    });
  return {
    catalog,
    setCatalog,
    openCatalog,
    catalogQuery,
    setCatalogQuery,
    editing,
    setEditing,
    add,
    move,
    moveAlgorithm,
    moveFeature,
    featureOrder,
    drop,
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
