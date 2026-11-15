import { createPortal } from 'react-dom';
import { Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { formatTimestamp } from '../components/formatTimestamp';
import type { ProjectFile } from './types';

export function FileCollection({
  projectId,
  actions,
}: {
  projectId: string;
  actions?: HTMLElement | null;
}) {
  const { items, setItems, errors, busy, upload } =
    useFileCollection(projectId);
  const [deleting, setDeleting] = useState<ProjectFile | null>(null);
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
          void upload(selected);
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
      <div className="collection-grid knowledge-grid">
        {items.map((item) => (
          <article key={item.id} className="card p-4 space-y-3">
            <h3 className="break-all">{item.name}</h3>
            <p>
              {item.size.toLocaleString('it-IT')} byte ·{' '}
              {formatTimestamp(item.createdAt)}
            </p>
            <a
              className="btn-secondary"
              href={`/api/v1/files/${item.id}/download`}
              download
            >
              Download
            </a>
            <button
              className="btn-secondary"
              aria-label={`Elimina file ${item.name}`}
              onClick={() => setDeleting(item)}
            >
              Elimina
            </button>
          </article>
        ))}
      </div>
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
          setDeleting(null);
        }}
      />
    </div>
  );
}

function useFileCollection(projectId: string) {
  const [items, setItems] = useState<ProjectFile[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api<ProjectFile[]>(`/projects/${projectId}/files`, {
      signal: controller.signal,
    })
      .then(setItems)
      .catch((error) => {
        if (!controller.signal.aborted) setErrors([String(error)]);
      });
    return () => controller.abort();
  }, [projectId]);
  async function upload(files: File[]) {
    setBusy(true);
    setErrors([]);
    for (const file of files) {
      try {
        if (file.size > 256 * 1024 * 1024)
          throw new Error('Il file supera 256 MiB.');
        const body = new FormData();
        body.set('file', file);
        const item = await api<ProjectFile>(
          `/projects/${projectId}/files/upload`,
          { method: 'POST', body },
        );
        setItems((previous) => [...previous, item]);
      } catch (error) {
        setErrors((previous) => [
          ...previous,
          `${file.name}: ${String(error)}`,
        ]);
      }
    }
    setBusy(false);
  }
  return { items, setItems, errors, busy, upload };
}
