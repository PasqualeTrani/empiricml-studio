import { schemaAccessors } from './previewSchema';
import { useEffect, useState } from 'react';
import { api, post } from '../api';
import {
  Catalog,
  Configuration,
  Dataset,
  Experiment,
  Laboratory,
} from '../types/empiric';
import { usePipelinePreview } from './usePipelinePreview';

export const emptyConfiguration = (): Configuration => ({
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
type Draft = { id: string; configuration: Configuration };
export function usePipelineEditor(isOpen: boolean, laboratory: Laboratory) {
  const [config, setConfig] = useState<Configuration>(emptyConfiguration);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<string[]>(
    [],
  );
  const previewState = usePipelinePreview(
    laboratory.id,
    config,
    isOpen && !!dataset,
  );
  useEffect(() => {
    if (!isOpen) return;
    let disposed = false;
    setConfig(emptyConfiguration());
    setDismissedSuggestions([]);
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
  }, [isOpen, laboratory.id, laboratory.datasetId, laboratory.problem]);
  const change = (values: Partial<Configuration>) =>
    setConfig((c) => ({ ...c, ...values }));
  const saveDraft = async () => {
    const saved = await post<Draft>(
      `/laboratories/${laboratory.id}/pipelines`,
      { ...config, name: config.name || 'Esperimento senza nome' },
    );
    setDrafts((current) => [...current, saved]);
    setError('Bozza salvata.');
  };
  const startExperiment = () =>
    post<Experiment>(`/laboratories/${laboratory.id}/experiments`, {
      ...config,
      name: config.name || 'Esperimento senza nome',
    });
  return {
    config,
    setConfig,
    change,
    catalog,
    drafts,
    dismissedSuggestions,
    dismissSuggestion: () =>
      setDismissedSuggestions((current) => [...current, config.modelAlgorithm]),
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
    startExperiment,
    ...previewState,
  };
}
