import type { PipelineEditor } from './CanvasCatalog';
import type { CanvasController, ComponentData } from './experimentFlow';
import type { ExperimentTooltipRow } from './ExperimentTooltip';
import { experimentLabel } from './experimentLabels';
import { hpoCounts } from './HpoSettings';
import type { ManualAlgorithm, PipelineStep } from '../types/empiric';

function formatScalar(value: unknown): string {
  if (value === null || value === undefined) return 'Predefinito';
  if (typeof value === 'boolean') return value ? 'Sì' : 'No';
  if (typeof value === 'string') return value.length ? value : 'Vuoto';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function formatParamValue(value: unknown): string {
  if (Array.isArray(value))
    return value.length ? value.map(formatScalar).join(', ') : 'Nessuna';
  return formatScalar(value);
}

function stepParameterRows(
  editor: PipelineEditor,
  step: PipelineStep,
): ExperimentTooltipRow[] {
  const definition = editor.catalog?.transformers.find(
    (item) => item.name === step.transformer,
  );
  if (definition?.parameters.length) {
    return definition.parameters.map((parameter) => {
      const configured = step.parameters[parameter.name];
      if (Object.hasOwn(step.parameters, parameter.name) && configured != null)
        return { label: parameter.name, value: formatParamValue(configured) };
      const fallback = parameter.default;
      return {
        label: parameter.name,
        value:
          fallback === null || fallback === '' || fallback === undefined
            ? 'Predefinito'
            : `${formatParamValue(fallback)} (predefinito)`,
      };
    });
  }
  const entries = Object.entries(step.parameters);
  if (!entries.length)
    return [{ label: 'Parametri', value: 'Valori predefiniti' }];
  return entries.map(([label, value]) => ({
    label,
    value: formatParamValue(value),
  }));
}

export function transformerData(
  editor: PipelineEditor,
  canvas: CanvasController,
  add: (data: ComponentData) => void,
) {
  const { config, preview } = editor;
  config.steps.forEach((step, index) => {
    const error =
      preview?.blockedStep?.stepId === step.id
        ? preview.blockedStep.message
        : undefined;
    add({
      kind: 'transformer',
      componentId: step.id,
      name: step.transformer,
      index,
      error,
      tooltip: {
        title: experimentLabel(step.transformer),
        category: `Passaggio ${index + 1}`,
        error,
        rows: [
          {
            label: 'Stato schema',
            value: editor.schemaStatus(index + 1) || 'Non disponibile',
          },
          ...stepParameterRows(editor, step),
        ],
      },
      edit: () => canvas.setEditing({ kind: 'step', step }),
    });
  });
}

export function featureData(
  editor: PipelineEditor,
  canvas: CanvasController,
  add: (data: ComponentData) => void,
) {
  const { config, preview } = editor;
  canvas.featureOrder.forEach((name, index) => {
    const columnType =
      (preview?.columns || editor.dataset?.columns)?.find(
        (c) => c.name === name,
      )?.type || 'Non disponibile';
    const origin = editor.generated(config.steps.length).includes(name)
      ? 'Generata'
      : 'Originale';
    const error = preview?.invalidFeatures.includes(name)
      ? 'Non disponibile'
      : undefined;
    add({
      kind: 'feature',
      componentId: name,
      name,
      index,
      error,
      tooltip: {
        title: name,
        category: 'Feature',
        error,
        rows: [
          { label: 'Tipo dato', value: columnType },
          { label: 'Origine', value: origin },
        ],
      },
      edit: () => canvas.setEditing({ kind: 'feature', name }),
    });
  });
}

function manualAlgorithmRows(
  algorithm: ManualAlgorithm,
): ExperimentTooltipRow[] {
  const mode = algorithm.baselinePresetId
    ? { label: 'Ricetta baseline', value: algorithm.baselinePresetId }
    : algorithm.search
      ? {
          label: 'Ricerca HPO',
          value: `${algorithm.search.searchType === 'grid' ? 'Grid Search' : 'Random Search'} · ${hpoCounts(algorithm.search).trials} prove`,
        }
      : { label: 'Modalità', value: 'Parametri fissi · 1 prova' };
  const candidates = (algorithm.search?.parameters || [])
    .filter((item) => item.values.length > 0)
    .map((item) => ({
      label: item.name,
      value: `${item.values.map(formatParamValue).join(' | ')} (candidati)`,
    }));
  const fixed = Object.entries(algorithm.hyperparameters).map(
    ([label, value]) => ({
      label,
      value: formatParamValue(value),
    }),
  );
  const params =
    candidates.length || fixed.length
      ? [...candidates, ...fixed]
      : [{ label: 'Parametri', value: 'Valori predefiniti' }];
  return [mode, ...params];
}

export function algorithmData(
  editor: PipelineEditor,
  canvas: CanvasController,
  add: (data: ComponentData) => void,
) {
  const { config } = editor;
  config.algorithms.forEach((algorithm, index) => {
    const baseline = algorithm.kind === 'baseline';
    const name = baseline ? 'Baseline native' : algorithm.modelAlgorithm;
    add({
      kind: 'model',
      componentId: algorithm.id,
      index,
      name,
      tooltip: {
        title: experimentLabel(name),
        category: baseline ? 'Batteria Baseline' : 'Algoritmo',
        rows: baseline
          ? [
              { label: 'Modalità', value: 'Batteria nativa' },
              {
                label: 'Ricette',
                value: `${editor.catalog?.baselines?.length || 0} ricette fisse`,
              },
            ]
          : manualAlgorithmRows(algorithm),
      },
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
  config.targetTransforms.forEach((name, index) => {
    const labelName = name ?? 'Nessuna trasformazione';
    const domain =
      editor.catalog?.targetTransforms?.find((t) => t.name === name)?.domain ||
      'Target originale';
    add({
      kind: 'target',
      componentId: name ?? 'original',
      name: labelName,
      index,
      tooltip: {
        title: experimentLabel(labelName),
        category: 'Trasformazione Target',
        rows: [
          { label: 'Formula', value: experimentLabel(labelName) },
          { label: 'Dominio', value: domain },
        ],
      },
      edit: () =>
        canvas.setEditing({
          kind: 'target',
          name: labelName,
          mode: 'edit',
        }),
    });
  });
}
