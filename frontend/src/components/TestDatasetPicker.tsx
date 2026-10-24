import { datasetChoices, datasetLabel } from '../etl/datasetChoices';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useDatasetUpload } from '../hooks/useDatasetUpload';
import { Dataset } from '../types/empiric';

export function TestDatasetPicker({
  projectId,
  trainingId,
  value,
  onChange,
  onUploading,
}: {
  projectId?: string;
  trainingId: string;
  value: string;
  onChange: (id: string) => void;
  onUploading?: (busy: boolean) => void;
}) {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [error, setError] = useState('');
  const [separator, setSeparator] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<Dataset[]>('/datasets', { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted)
          setDatasets((current) => [
            ...new Map(
              [...datasetChoices(data, projectId), ...current].map((d) => [
                d.id,
                d,
              ]),
            ).values(),
          ]);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    return () => controller.abort();
  }, [projectId]);
  const { upload, uploading } = useDatasetUpload(
    separator,
    (saved) => {
      setDatasets((current) => [...current, saved]);
      onChange(saved.id);
    },
    setError,
  );
  useEffect(() => {
    onUploading?.(uploading);
  }, [uploading, onUploading]);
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
      <label>
        Separatore CSV del test
        <input
          maxLength={1}
          value={separator}
          onChange={(event) => setSeparator(event.target.value)}
        />
      </label>
      <label>
        Carica test CSV o Parquet
        <input
          disabled={uploading}
          type="file"
          accept=".csv,.parquet"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            event.target.value = '';
          }}
        />
      </label>
      {uploading && <p role="status">Caricamento test set…</p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
