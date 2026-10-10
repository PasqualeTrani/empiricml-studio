import { post } from '../api';
import { EditorConfiguration, Experiment } from '../types/empiric';

export async function startExperiment(
  laboratoryId: string,
  config: EditorConfiguration,
) {
  const { editor, ...configuration } = config;
  const common = {
    ...configuration,
    name: config.name || 'Esperimento senza nome',
  };
  const path = `/laboratories/${laboratoryId}`;
  if (!editor || editor.mode === 'single')
    return [await post<Experiment>(`${path}/experiments`, common)];
  const body =
    editor.mode === 'baseline'
      ? {
          name: common.name,
          description: common.description,
          steps: common.steps,
          features: common.features,
          classificationThreshold: common.classificationThreshold,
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
