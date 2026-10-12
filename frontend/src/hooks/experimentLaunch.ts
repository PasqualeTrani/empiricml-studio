import { post } from '../api';
import { EditorConfiguration, Experiment } from '../types/empiric';

export async function startExperiment(
  laboratoryId: string,
  config: EditorConfiguration,
) {
  const { editor, ...configuration } = config;
  if (editor?.mode !== 'baseline' && !config.modelAlgorithm)
    throw new Error('Seleziona un algoritmo');
  const common = {
    ...configuration,
    earlyStopping: false,
    classificationThreshold: 0.5,
    name: config.name || 'Esperimento senza nome',
  };
  const path = `/laboratories/${laboratoryId}`;
  if (!editor || editor.mode === 'single')
    return [await post<Experiment>(`${path}/experiments`, common)];
  if (editor.mode === 'hpo') {
    const hpo = editor.hpo;
    if (!hpo) throw new Error('Configura lo spazio HPO');
    const launch = await post<{ experiments: Experiment[] }>(
      `${path}/hpo-experiments`,
      {
        configuration: common,
        parameterGrid: Object.fromEntries(
          hpo.parameters.map((p) => [p.name, p.values]),
        ),
        searchType: hpo.searchType,
        numSamples: hpo.searchType === 'random' ? hpo.numSamples : undefined,
        randomSeed: hpo.searchType === 'random' ? hpo.randomSeed : 0,
        primaryMetric: hpo.primaryMetric,
      },
    );
    return launch.experiments;
  }
  const body =
    editor.mode === 'baseline'
      ? {
          name: common.name,
          description: common.description,
          steps: common.steps,
          features: common.features,
          classificationThreshold: common.classificationThreshold,
          targetTransform: common.targetTransform ?? null,
        }
      : {
          configuration: common,
          parameter: editor.parameter,
          values: editor.values,
        };
  const endpoint =
    editor.mode === 'baseline' ? 'base-experiments' : 'multi-run-experiments';
  const launch = await post<{ experiments: Experiment[] }>(
    `${path}/${endpoint}`,
    body,
  );
  return launch.experiments;
}
