import type { PipelineEditor } from './CanvasCatalog';
import type { CanvasController, ComponentData } from './experimentFlow';
import { hpoCounts } from './HpoSettings';

export function transformerData(
  editor: PipelineEditor,
  canvas: CanvasController,
  add: (data: ComponentData) => void,
) {
  const { config, preview } = editor;
  config.steps.forEach((step, index) =>
    add({
      kind: 'transformer',
      componentId: step.id,
      name: step.transformer,
      index,
      detail: `${editor.schemaStatus(index + 1)} · ${JSON.stringify(step.parameters)}`,
      error:
        preview?.blockedStep?.stepId === step.id
          ? preview.blockedStep.message
          : undefined,
      edit: () => canvas.setEditing({ kind: 'step', step }),
    }),
  );
}

export function featureData(
  editor: PipelineEditor,
  canvas: CanvasController,
  add: (data: ComponentData) => void,
) {
  const { config, preview } = editor;
  canvas.featureOrder.forEach((name, index) =>
    add({
      kind: 'feature',
      componentId: name,
      name,
      index,
      detail: `${(preview?.columns || editor.dataset?.columns)?.find((c) => c.name === name)?.type || 'Non disponibile'} · ${editor.generated(config.steps.length).includes(name) ? 'Generata' : 'Originale'}`,
      error: preview?.invalidFeatures.includes(name)
        ? 'Non disponibile'
        : undefined,
      edit: () => canvas.setEditing({ kind: 'feature', name }),
    }),
  );
}

export function algorithmData(
  editor: PipelineEditor,
  canvas: CanvasController,
  add: (data: ComponentData) => void,
) {
  const { config } = editor;
  config.algorithms.forEach((algorithm, index) => {
    const baseline = algorithm.kind === 'baseline';
    add({
      kind: 'model',
      componentId: algorithm.id,
      index,
      name: baseline ? 'Baseline native' : algorithm.modelAlgorithm,
      detail: baseline
        ? `${editor.catalog?.baselines?.length || 0} ricette fisse`
        : `${algorithm.search ? `${algorithm.search.searchType} · ${hpoCounts(algorithm.search).trials} prove` : 'Parametri fissi · 1 prova'} · ${JSON.stringify(algorithm.hyperparameters)}`,
      edit: () =>
        canvas.setEditing(
          baseline
            ? { kind: 'baseline', id: algorithm.id }
            : {
                kind: 'model',
                name: algorithm.modelAlgorithm,
                id: algorithm.id,
              },
        ),
    });
  });
}

export function targetData(
  editor: PipelineEditor,
  canvas: CanvasController,
  add: (data: ComponentData) => void,
) {
  const { config } = editor;
  config.targetTransforms.forEach((name, index) =>
    add({
      kind: 'target',
      componentId: name ?? 'original',
      name: name ?? 'Nessuna trasformazione',
      index,
      detail:
        editor.catalog?.targetTransforms?.find((t) => t.name === name)
          ?.domain || 'Target originale',
      edit: () =>
        canvas.setEditing({
          kind: 'target',
          name: name ?? 'Nessuna trasformazione',
          mode: 'edit',
        }),
    }),
  );
}
