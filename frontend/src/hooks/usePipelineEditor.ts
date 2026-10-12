import { startExperiment } from './experimentLaunch';
import { schemaAccessors } from './previewSchema';
import { useEffect, useState } from 'react';
import { api } from '../api';
import {
  Catalog,
  EditorConfiguration,
  Dataset,
  Laboratory,
} from '../types/empiric';
import { usePipelinePreview } from './usePipelinePreview';

export const emptyConfiguration = (): EditorConfiguration => ({
  name: '',
  description: '',
  modelAlgorithm: null,
  steps: [],
  features: [],
  hyperparameters: {},
  earlyStopping: false,
  earlyStoppingRounds: 20,
  validationFraction: 0.2,
  classificationThreshold: 0.5,
});
export function usePipelineEditor(
  isOpen: boolean,
  laboratory: Laboratory,
  initialConfiguration?: EditorConfiguration,
) {
  const [config, setConfig] = useState<EditorConfiguration>(emptyConfiguration);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const previewState = usePipelinePreview(
    laboratory.id,
    config,
    isOpen && !!dataset,
  );
  useEffect(() => {
    if (!isOpen) return;
    let disposed = false;
    setConfig({
      ...(initialConfiguration || emptyConfiguration()),
      earlyStopping: false,
      classificationThreshold: 0.5,
      ...(laboratory.problem === 'binary' ? { targetTransform: null } : {}),
    });
    setError('');
    setDataset(null);
    Promise.all([
      api<Catalog>(`/catalogs?problem=${laboratory.problem}`),
      api<Dataset>(`/datasets/${laboratory.datasetId}`),
    ])
      .then(([c, d]) => {
        if (!disposed) {
          setCatalog(c);
          setDataset(d);
        }
      })
      .catch((e) => {
        if (!disposed) setError(String(e));
      });
    return () => {
      disposed = true;
    };
  }, [
    isOpen,
    laboratory.id,
    laboratory.datasetId,
    laboratory.problem,
    initialConfiguration,
  ]);
  const change = (values: Partial<EditorConfiguration>) =>
    setConfig((current) => updateConfiguration(current, values));
  return {
    config,
    setConfig,
    change,
    catalog,
    dataset,
    ...schemaAccessors(
      dataset,
      previewState.preview,
      laboratory.targetVariable,
      previewState.previewStatus,
    ),
    error,
    setError,
    busy,
    setBusy,
    startExperiment: () => startExperiment(laboratory.id, config),
    ...previewState,
  };
}

export function updateConfiguration(
  current: EditorConfiguration,
  values: Partial<EditorConfiguration>,
) {
  if (
    values.modelAlgorithm === undefined ||
    values.modelAlgorithm === current.modelAlgorithm
  )
    return { ...current, ...values };
  const editor = current.editor;
  return {
    ...current,
    ...values,
    baselinePresetId: null,
    editor: {
      mode: editor?.mode || 'single',
      parameter: '',
      values: [],
      ...(editor?.hpo ? { hpo: { ...editor.hpo, parameters: [] } } : {}),
    },
  };
}
