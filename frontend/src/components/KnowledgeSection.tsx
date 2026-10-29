import { Trash2, Upload, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import '../knowledge/knowledge.css';
import { importMarkdown } from '../knowledge/markdownFiles';
import type { Collection, Resource, Summary } from '../knowledge/types';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { formatTimestamp } from './formatTimestamp';

interface KnowledgeSectionProps {
  projectId: string;
  onOpen: (resource: Resource, trigger: HTMLElement | null) => void;
  refreshKey?: number;
}

function useKnowledgeSection({
  projectId,
  onOpen,
  refreshKey = 0,
}: KnowledgeSectionProps) {
  const [tab, setTab] = useState<Collection | 'dashboard'>('documents');
  const [items, setItems] = useState<Summary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<Summary | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const loadedCollection = useRef('');
  useEffect(() => {
    let active = true;
    const collectionKey = `${projectId}/${tab}`;
    if (loadedCollection.current !== collectionKey) setLoading(true);
    loadedCollection.current = collectionKey;
    setError('');
    if (tab === 'dashboard') return;
    api<Summary[]>(`/projects/${projectId}/${tab}`)
      .then((result) => {
        if (active) {
          setItems(result);
          setLoading(false);
        }
      })
      .catch((failure) => {
        if (active) {
          setError(String(failure));
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [projectId, tab, refreshKey]);
  async function perform(
    operation: () => Promise<Resource>,
    trigger = document.activeElement as HTMLElement | null,
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      onOpen(await operation(), trigger);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return {
    projectId,
    onOpen,
    tab,
    setTab,
    items,
    setItems,
    loading,
    busy,
    error,
    deleting,
    setDeleting,
    file,
    perform,
  };
}

export function KnowledgeSection(props: KnowledgeSectionProps) {
  const state = useKnowledgeSection(props);
  const { tab, setTab, setItems, error, deleting, setDeleting } = state;
  return (
    <section
      className="px-5 lg:px-8 py-6 max-w-7xl mx-auto"
      aria-label="Knowledge"
    >
      <div className="knowledge-collection-toolbar">
        <div
          role="tablist"
          aria-label="Risorse Knowledge"
          className="knowledge-tabs"
        >
          {(
            [
              ['documents', 'Docs'],
              ['diagrams', 'Notebook'],
              ['dashboard', 'Dashboard'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <KnowledgeActions state={state} />
      </div>
      {tab !== 'dashboard' && (
        <h2 className="text-xl font-semibold mb-5">
          {tab === 'documents' ? 'Docs' : 'Notebook'}
        </h2>
      )}
      {error && <p role="alert">{error}</p>}
      <KnowledgeCollection state={state} />
      <ConfirmDeleteModal
        isOpen={!!deleting}
        title={tab === 'documents' ? 'Elimina documento' : 'Elimina notebook'}
        itemType={tab === 'documents' ? 'documento' : 'notebook'}
        itemName={deleting?.title || ''}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await api(`/records/${deleting.id}`, { method: 'DELETE' });
          setItems((current) =>
            current.filter((item) => item.id !== deleting.id),
          );
          setDeleting(null);
        }}
      />
    </section>
  );
}

function KnowledgeActions({
  state,
}: {
  state: Pick<
    ReturnType<typeof useKnowledgeSection>,
    'tab' | 'file' | 'perform' | 'projectId' | 'busy'
  >;
}) {
  const { tab, file, perform, projectId, busy } = state;
  return (
    <>
      {tab !== 'dashboard' && (
        <div className="flex gap-2">
          {tab === 'documents' && (
            <>
              <input
                ref={file}
                type="file"
                accept=".md,text/markdown"
                hidden
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  event.target.value = '';
                  if (selected)
                    void perform(async () => {
                      await importMarkdown(selected);
                      const body = new FormData();
                      body.append('file', selected);
                      return api<Resource>(
                        `/projects/${projectId}/documents/upload`,
                        { method: 'POST', body },
                      );
                    });
                }}
              />
              <button
                className="btn-secondary"
                disabled={busy}
                onClick={() => file.current?.click()}
              >
                <Upload size={16} aria-hidden="true" /> Upload
              </button>
            </>
          )}
          <button
            className="btn-primary new-experiment-action"
            disabled={busy}
            onClick={(event) =>
              void perform(
                () =>
                  post<Resource>(`/projects/${projectId}/${tab}`, {
                    title:
                      tab === 'documents'
                        ? 'Nuovo documento'
                        : 'Nuovo notebook',
                  }),
                event.currentTarget,
              )
            }
          >
            <Plus
              size={16}
              className="new-experiment-plus"
              aria-hidden="true"
            />
            {tab === 'documents' ? 'Nuovo documento' : 'Nuovo notebook'}
          </button>
        </div>
      )}
    </>
  );
}

function KnowledgeCollection({
  state,
}: {
  state: Pick<
    ReturnType<typeof useKnowledgeSection>,
    'tab' | 'loading' | 'items' | 'busy' | 'perform' | 'setDeleting'
  >;
}) {
  const { tab, loading, items, busy, perform, setDeleting } = state;
  return (
    <>
      {tab === 'dashboard' ? (
        <div className="card p-16 text-center">
          <h2>Dashboard</h2>
          <p>Le dashboard arriveranno presto.</p>
          <button disabled className="btn-secondary mt-6">
            Nuova dashboard
          </button>
        </div>
      ) : loading ? (
        <p role="status">Caricamento…</p>
      ) : (
        <div className="knowledge-grid">
          {items.length === 0 && (
            <p>
              Nessun {tab === 'documents' ? 'documento' : 'notebook'}. Crea il
              primo per iniziare.
            </p>
          )}
          {items.map((item) => (
            <div key={item.id} className="card card-hover knowledge-card group">
              <button
                className="knowledge-card-open"
                disabled={busy}
                onClick={(event) =>
                  void perform(
                    () => api<Resource>(`/${tab}/${item.id}`),
                    event.currentTarget,
                  )
                }
              >
                <h2>{item.title}</h2>
                <p>Modificato {formatTimestamp(item.updatedAt)}</p>
                <p>Creato {formatTimestamp(item.createdAt)}</p>
              </button>
              <button
                className="card-delete"
                aria-label={`Elimina ${tab === 'documents' ? 'documento' : 'notebook'} ${item.title}`}
                onClick={() => setDeleting(item)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
