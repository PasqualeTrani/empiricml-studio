import { useState } from 'react';
import type { ExperimentComposition } from '../types/empiric';
import { toComposition } from '../hooks/experimentComposition';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { schemaAccessors } from '../hooks/previewSchema';
import { useTrainingDatasets, useTrainingCatalog } from './useTrainingSources';
import { useTrainingPreview } from './useTrainingPreview';
import type { Pipeline, PipelineSource } from './types';

export function useTrainingEditor(
  projectId: string,
  initial?: Pipeline,
  source?: PipelineSource,
) {
  const defaults = initialValues(initial, source);
  const [config, setConfig] = useState(() =>
    toComposition(defaults.configuration),
  );
  const [selection, setDatasetId] = useState<string | null>(
    initial?.projectDatasetId || null,
  );
  const [problem, setProblem] = useState(defaults.problem);
  const [target, setTarget] = useState(defaults.target);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sources = useTrainingDatasets(projectId, source?.laboratory.datasetId);
  const { catalog, error: catalogError } = useTrainingCatalog(problem);
  const datasetId = selection ?? sources.sourceId;
  const dataset =
    sources.datasets.find((d) => d.id === datasetId)?.currentVersion || null;
  const key = JSON.stringify({
    datasetId,
    version: dataset?.id,
    target,
    problem,
    steps: config.steps,
  });
  const preview = useTrainingPreview(projectId, key, config.features);
  return {
    config,
    change: (values: Partial<ExperimentComposition>) =>
      setConfig((current) => ({ ...current, ...values })),
    catalog,
    dataset,
    datasets: sources.datasets,
    datasetId,
    setDatasetId,
    problem,
    setProblem,
    target,
    setTarget,
    ...schemaAccessors(dataset, preview.preview, target, preview.previewStatus),
    ...preview,
    error: error || sources.error || catalogError,
    setError,
    busy,
    setBusy,
    singleModel: true,
  };
}

function initialValues(initial?: Pipeline, source?: PipelineSource) {
  return {
    configuration:
      initial?.configuration ||
      source?.experiment.configuration ||
      emptyConfiguration(),
    problem:
      initial?.problem || source?.laboratory.problem || ('regression' as const),
    target: initial?.targetVariable || source?.laboratory.targetVariable || '',
  };
}
