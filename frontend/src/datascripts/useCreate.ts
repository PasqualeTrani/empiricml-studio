import { useEffect, useRef, useState } from 'react';
import { defaultSettings } from '../etl/DatasetSettings';
import type { ProjectDataset } from '../etl/types';
import { post } from '../api';
import { createRun } from './createRun';
import { defaults, type Datascript } from './types';

export function useCreate(
  projectId: string,
  onOpen: (script: Datascript, error: string) => void,
  onComplete: () => void,
  onClose: () => void,
) {
  const [datasetSettings, setDatasetSettings] = useState(defaultSettings);
  const [value, setValue] = useState(defaults);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  useEffect(() => {
    const block = (event: Event) => {
      if (submitting.current) event.preventDefault();
    };
    window.addEventListener('studio-before-navigate', block);
    window.addEventListener('beforeunload', block);
    return () => {
      window.removeEventListener('studio-before-navigate', block);
      window.removeEventListener('beforeunload', block);
    };
  }, []);
  async function create(form: HTMLFormElement) {
    if (submitting.current || pending) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    let script: Datascript | null = null;
    try {
      const data = new FormData(form);
      const created = await post<{
        producer: Datascript;
        dataset: ProjectDataset;
      }>(`/projects/${projectId}/datasets`, {
        name: data.get('name'),
        description: data.get('description'),
        ...value,
        datasetSettings,
      });
      script = created.producer;
      await createRun(script);
      onComplete();
    } catch (failure) {
      if (script) onOpen(script, String(failure));
      else setError(String(failure));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return {
    datasetSettings,
    setDatasetSettings,
    value,
    setValue,
    pending,
    setPending,
    busy,
    error,
    setError,
    create,
    close: () => {
      if (!submitting.current) onClose();
    },
  };
}
