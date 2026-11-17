import {
  resourceOperations,
  useResourceOperations,
  type Upload as UploadRow,
} from '../hooks/resourceOperations';
import { fileColumns } from '../components/resourceColumns';
import { ResourceTable } from '../components/ResourceTable';
import { createPortal } from 'react-dom';
import { Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import type { ProjectFile } from './types';

export function FileCollection({
  projectId,
  actions,
}: {
  projectId: string;
  actions?: HTMLElement | null;
}) {
  const {
    items: serverItems,
    setItems,
    errors,
    setErrors,
    loading,
  } = useFileCollection(projectId);
  const operations = useResourceOperations();
  const items = operations.files(projectId, serverItems);
  const busy = items.some((item) => item.status === 'loading');
  const [deleting, setDeleting] = useState<UploadRow | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const uploadButton = (
    <button
      className="btn-secondary"
      disabled={busy}
      onClick={() => input.current?.click()}
    >
      <Upload size={16} aria-hidden="true" />
      {busy ? 'Caricamento…' : 'Upload'}
    </button>
  );
  return (
    <div className="space-y-4">
      <input
        ref={input}
        aria-label="Carica file"
        type="file"
        multiple
        hidden
        disabled={busy}
        onChange={(event) => {
          const selected = Array.from(event.target.files || []);
          event.target.value = '';
          operations.upload(projectId, selected);
        }}
      />
      {actions ? createPortal(uploadButton, actions) : uploadButton}
      {errors.map((error, index) => (
        <p role="alert" key={index}>
          {error}
        </p>
      ))}
      {!items.length && (
        <p>
          Nessun file. Carica i file del progetto (massimo 256 MiB per file).
        </p>
      )}
      <ResourceTable
        loading={loading}
        label="Files"
        items={items}
        columns={fileColumns<UploadRow>(
          (item) => item.name,
          (item) => item.size,
        )}
        presentation={(item) => item}
        actions={(item) =>
          item.status === 'error'
            ? [
                { label: 'Riprova', run: () => operations.retryUpload(item) },
                { label: 'Rimuovi', run: () => operations.removeUpload(item) },
              ]
            : item.status === 'loading'
              ? []
              : [
                  {
                    label: 'Download',
                    href: `/api/v1/files/${item.id}/download`,
                  },
                  {
                    label: 'Duplica',
                    run: () => {
                      void post<ProjectFile>(
                        `/files/${item.id}/copies`,
                        undefined,
                      ).then(
                        (copied) =>
                          setItems((previous) => [...previous, copied]),
                        (error) => setErrors([String(error)]),
                      );
                    },
                  },
                  { label: 'Elimina', run: () => setDeleting(item) },
                ]
        }
      />
      <ConfirmDeleteModal
        isOpen={!!deleting}
        title="Elimina file"
        itemType="file"
        itemName={deleting?.name || ''}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await api(`/records/${deleting.id}`, { method: 'DELETE' });
          setItems((previous) =>
            previous.filter((item) => item.id !== deleting.id),
          );
          operations.removeUpload(deleting);
          setDeleting(null);
        }}
      />
    </div>
  );
}

function useFileCollection(projectId: string) {
  const [items, setItems] = useState<ProjectFile[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    void api<ProjectFile[]>(`/projects/${projectId}/files`, {
      signal: controller.signal,
    })
      .then((items) => {
        if (!controller.signal.aborted) {
          resourceOperations.reconcileFiles(items);
          setItems(items);
          setLoading(false);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setErrors([String(error)]);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [projectId]);
  return { items, setItems, errors, setErrors, loading };
}
