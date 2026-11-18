import type { RefObject } from 'react';
import { api } from '../api';
import { previewConfiguration } from '../hooks/previewSchema';
import type { DatasetSettings } from '../etl/DatasetSettings';
import type { useTrainingEditor } from './useTrainingEditor';
import type { Pipeline, PipelineSource } from './types';
type Editor = ReturnType<typeof useTrainingEditor>;
interface Submission {
  projectId: string;
  source?: PipelineSource;
  editor: Editor;
  settings: DatasetSettings;
  saved?: Pipeline;
  setSaved: (value: Pipeline) => void;
  sending: RefObject<boolean>;
  disabled: boolean;
  onLaunched: () => void;
  onBusyChange: (value: boolean) => void;
}
export function usePipelineSave({
  projectId,
  source,
  editor,
  settings,
  saved,
  setSaved,
  sending,
  disabled,
  onLaunched,
  onBusyChange,
}: Submission) {
  const { config } = editor;
  async function save(launch: boolean) {
    if (sending.current || disabled) return;
    sending.current = true;
    editor.setBusy(true);
    onBusyChange(true);
    editor.setError('');
    try {
      const configuration = trainingConfiguration(config);
      const result = await api<Pipeline>(
        saved ? `/pipelines/${saved.id}` : `/projects/${projectId}/pipelines`,
        {
          method: saved ? 'PUT' : 'POST',
          body: JSON.stringify({
            name: config.name,
            description: config.description,
            configuration,
            projectDatasetId: editor.datasetId,
            problem: editor.problem,
            targetVariable: editor.target,
            cron: settings.cron,
            granularity: settings.granularity,
            revision: saved?.revision,
            sourceExperimentId: !saved ? source?.experiment.id : undefined,
            launch,
          }),
        },
      );
      setSaved(result);
      if (launch) {
        onBusyChange(false);
        onLaunched();
      }
    } catch (error) {
      editor.setError(String(error));
    } finally {
      sending.current = false;
      editor.setBusy(false);
      onBusyChange(false);
    }
  }
  return save;
}

export function canTrain(editor: Editor) {
  const { config } = editor;
  const algorithm = config.algorithms[0];
  return (
    config.name.trim() &&
    config.features.length &&
    algorithm?.kind === 'manual' &&
    editor.previewReady &&
    !editor.preview?.invalidFeatures.length
  );
}

function trainingConfiguration(config: Editor['config']) {
  const algorithm = config.algorithms[0];
  if (algorithm?.kind !== 'manual') throw new Error('Seleziona un algoritmo.');
  return {
    ...previewConfiguration,
    name: config.name,
    description: config.description,
    steps: config.steps,
    features: config.features,
    modelAlgorithm: algorithm.modelAlgorithm,
    hyperparameters: algorithm.hyperparameters,
    baselinePresetId: algorithm.baselinePresetId,
    targetTransform: config.targetTransforms[0] || null,
  };
}
