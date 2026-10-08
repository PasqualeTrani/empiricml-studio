import { useRef, useState } from 'react';
import { api } from '../api';
import { Dataset } from '../types/empiric';

export function useDatasetUpload(
  separator: string,
  onUploaded: (dataset: Dataset) => void,
  setError: (message: string) => void,
) {
  const lock = useRef(false);
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    if (lock.current) return;
    lock.current = true;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      if (separator) form.append('separator', separator);
      onUploaded(
        await api<Dataset>('/datasets', { method: 'POST', body: form }),
      );
    } catch (error) {
      setError(String(error));
    } finally {
      lock.current = false;
      setUploading(false);
    }
  };
  return { uploading, upload, uploadLock: lock };
}
