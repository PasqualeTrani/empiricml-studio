import { useEffect, useState } from 'react';
import { api } from '../api';
import type { ProjectFile } from './types';

export function useProjectFiles(
  projectId: string,
  onError: (error: string) => void,
) {
  const [files, setFiles] = useState<ProjectFile[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void api<ProjectFile[]>(`/projects/${projectId}/files`, {
      signal: controller.signal,
    })
      .then(setFiles)
      .catch((error) => {
        if (!controller.signal.aborted) onError(String(error));
      });
    return () => controller.abort();
  }, [projectId, onError]);
  return files;
}
