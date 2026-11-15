import { ReadModeSelect } from '../etl/DatasetSettings';
import { datasetChoices, datasetLabel } from '../etl/datasetChoices';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Dataset } from '../types/empiric';

export function TestDatasetPicker({
  projectId,
  trainingId,
  value,
  onChange,
  readMode,
  onReadMode,
}: {
  projectId?: string;
  trainingId: string;
  value: string;
  onChange: (id: string) => void;
  readMode?: 'latest' | 'all';
  onReadMode?: (mode: 'latest' | 'all') => void;
}) {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<Dataset[]>('/datasets', { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted)
          setDatasets(datasetChoices(data, projectId));
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    return () => controller.abort();
  }, [projectId]);
  return (
    <fieldset>
      <legend>Test set separato (opzionale)</legend>
      <p>
        Una volta associato è immutabile. Deve contenere le colonne originali,
        incluso il target.
      </p>
      <label>
        Dataset di test
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Nessun test set</option>
          {datasets
            .filter((d) => d.id !== trainingId)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {datasetLabel(d)}
              </option>
            ))}
        </select>
      </label>
      {onReadMode && (
        <ReadModeSelect
          label="Lettura test set"
          value={readMode || 'latest'}
          onChange={onReadMode}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
