import { startExperiment } from './experimentLaunch';
import { schemaAccessors } from './previewSchema';
import { useEffect, useState } from 'react';
import { api, post } from '../api';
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
  modelAlgorithm: 'XGBoost',
  steps: [],
  features: [],
  hyperparameters: {},
  earlyStopping: false,
  earlyStoppingRounds: 20,
  validationFraction: 0.2,
  classificationThreshold: 0.5,
});
type Draft = { id: string; configuration: EditorConfiguration };
export function usePipelineEditor(
  isOpen: boolean,
  laboratory: Laboratory,
  initialConfiguration?: EditorConfiguration,
) {
  const [config, setConfig] = useState<EditorConfiguration>(emptyConfiguration);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const previewState = usePipelinePreview(
    laboratory.id,
    config.editor?.mode === 'baseline'
      ? { ...config, earlyStopping: false }
      : config,
    isOpen && !!dataset,
  );
  useEffect(() => {
    if (!isOpen) return;
    let disposed = false;
    setConfig(initialConfiguration || emptyConfiguration());
    setError('');
    setDataset(null);
    Promise.all([
      api<Catalog>(`/catalogs?problem=${laboratory.problem}`),
      api<Dataset>(`/datasets/${laboratory.datasetId}`),
      api<Draft[]>(`/laboratories/${laboratory.id}/pipelines`),
    ])
      .then(([c, d, p]) => {
        if (!disposed) {
          setCatalog(c);
          setDataset(d);
          setDrafts(p);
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
  const saveDraft = async () => {
    const saved = await post<Draft>(
      `/laboratories/${laboratory.id}/pipelines`,
      { ...config, name: config.name || 'Esperimento senza nome' },
    );
    setDrafts((current) => [...current, saved]);
    setError('Bozza salvata.');
  };
  return {
    config,
    setConfig,
    change,
    catalog,
    drafts,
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
    saveDraft,
    startExperiment: () => startExperiment(laboratory.id, config),
    ...previewState,
  };
}

function updateConfiguration(
  current: EditorConfiguration,
  values: Partial<EditorConfiguration>,
) {
  if (
    !values.modelAlgorithm ||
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
