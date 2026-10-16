import {
  AlgorithmConfiguration,
  Configuration,
  EditorConfiguration,
  ExperimentComposition,
  ManualAlgorithm,
} from '../types/empiric';
import { hpoCounts } from '../components/HpoSettings';

export function copyExperimentConfiguration(
  config: Configuration,
): EditorConfiguration {
  const suffix = ' · Copia';
  return {
    ...structuredClone(config),
    name:
      Array.from(config.name)
        .slice(0, 200 - suffix.length)
        .join('') + suffix,
    editor: undefined,
  };
}

export function toComposition(
  config: EditorConfiguration,
  problem = 'regression',
): ExperimentComposition {
  const algorithms: AlgorithmConfiguration[] = [];
  if (config.editor?.mode === 'baseline')
    algorithms.push({ id: crypto.randomUUID(), kind: 'baseline' });
  else if (config.modelAlgorithm) {
    const algorithm: ManualAlgorithm = {
      id: crypto.randomUUID(),
      kind: 'manual',
      modelAlgorithm: config.modelAlgorithm,
      hyperparameters: structuredClone(config.hyperparameters),
      baselinePresetId: config.baselinePresetId || config.baselinePreset?.id,
    };
    if (config.editor?.mode === 'hpo') algorithm.search = config.editor.hpo;
    if (config.editor?.mode === 'multi-run')
      algorithm.search = {
        parameters: [
          { name: config.editor.parameter, values: config.editor.values },
        ],
        searchType: 'grid',
        randomSeed: 0,
        primaryMetric: null,
      };
    for (const parameter of algorithm.search?.parameters || [])
      delete algorithm.hyperparameters[parameter.name];
    algorithms.push(algorithm);
  }
  return {
    name: config.name,
    description: config.description,
    steps: structuredClone(config.steps),
    features: [...config.features],
    earlyStopping: false,
    validationFraction: 0.2,
    algorithms,
    targetTransforms:
      problem === 'binary' || !config.targetTransform
        ? []
        : [config.targetTransform],
  };
}

export function compositionCounts(
  config: ExperimentComposition,
  baselineCount: number,
) {
  const searches = config.algorithms.flatMap((a) =>
    a.kind === 'manual' && a.search ? [hpoCounts(a.search)] : [],
  );
  const perTarget = config.algorithms.reduce(
    (sum, a) =>
      sum +
      (a.kind === 'baseline'
        ? baselineCount
        : a.search
          ? hpoCounts(a.search).trials
          : 1),
    0,
  );
  const total = perTarget * Math.max(1, config.targetTransforms.length);
  const error = searches.some((s) => !s.valid)
    ? 'Ricerca non valida: candidati distinti, massimo 10.000 combinazioni e 256 prove.'
    : total > 256
      ? 'Il lancio supera il limite complessivo di 256 esperimenti.'
      : '';
  return { total, error, valid: total > 0 && !error };
}
