import { fileColumns } from './resourceColumns';
import { ResourceTable } from './ResourceTable';
import { FileCollection } from '../files/Collection';
import { Upload, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import '../knowledge/knowledge.css';
import { COLLECTION_LABELS } from '../knowledge/collectionLabels';
import { importMarkdown } from '../knowledge/markdownFiles';
import type {
  KnowledgeResource as Resource,
  Summary,
} from '../knowledge/types';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

export type KnowledgeTab =
  | 'documents'
  | 'diagrams'
  | 'python-notebooks'
  | 'files';
interface KnowledgeSectionProps {
  tab?: KnowledgeTab;
  projectId: string;
  onOpen: (resource: Resource, trigger: HTMLElement | null) => void;
  refreshKey?: number;
}

function useKnowledgeSection({
  projectId,
  onOpen,
  refreshKey = 0,
  tab: selectedTab = 'documents',
}: KnowledgeSectionProps) {
  const [tab, setTab] = useState<
    'documents' | 'diagrams' | 'python-notebooks' | 'files'
  >(selectedTab);
  useEffect(() => setTab(selectedTab), [selectedTab]);
  const [items, setItems] = useState<Summary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<Summary | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const loadedCollection = useRef('');
  useEffect(() => {
    if (tab === 'files') return;
    let active = true;
    const collectionKey = `${projectId}/${tab}`;
    if (loadedCollection.current !== collectionKey) setLoading(true);
    loadedCollection.current = collectionKey;
    setError('');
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
  const [fileActions, setFileActions] = useState<HTMLDivElement | null>(null);
  const { tab, setItems, error, deleting, setDeleting } = state;
  return (
    <section className="resource-collection" aria-label="Knowledge">
      <div className="knowledge-collection-toolbar">
        <h2 className="text-xl font-semibold">
          {COLLECTION_LABELS[tab].label}
        </h2>
        {tab === 'files' ? (
          <div ref={setFileActions} />
        ) : (
          <KnowledgeActions state={state} />
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {tab === 'files' ? (
        <FileCollection
          key={props.projectId}
          projectId={props.projectId}
          actions={fileActions}
        />
      ) : (
        <KnowledgeCollection state={state} />
      )}
      <ConfirmDeleteModal
        isOpen={!!deleting}
        title={COLLECTION_LABELS[tab].delete}
        itemType={COLLECTION_LABELS[tab].singular}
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
      {
        <div className="flex gap-2">
          {tab !== 'diagrams' && (
            <>
              <input
                ref={file}
                type="file"
                accept={tab === 'documents' ? '.md,text/markdown' : '.ipynb'}
                hidden
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  event.target.value = '';
                  if (selected)
                    void perform(async () => {
                      if (tab === 'documents') await importMarkdown(selected);
                      const body = new FormData();
                      body.append('file', selected);
                      return api<Resource>(
                        `/projects/${projectId}/${tab}/upload`,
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
                    title: COLLECTION_LABELS[tab].create,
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
            {COLLECTION_LABELS[tab].create}
          </button>
        </div>
      }
    </>
  );
}

function KnowledgeCollection({
  state,
}: {
  state: Pick<
    ReturnType<typeof useKnowledgeSection>,
    | 'tab'
    | 'loading'
    | 'items'
    | 'perform'
    | 'setDeleting'
    | 'setItems'
    | 'projectId'
  >;
}) {
  const { tab, loading, items, perform, setDeleting, setItems } = state;
  const [error, setError] = useState('');
  async function duplicate(item: Summary) {
    try {
      await post(`/${tab}/${item.id}/copies`, undefined);
      setItems(await api<Summary[]>(`/projects/${state.projectId}/${tab}`));
    } catch (failure) {
      setError(String(failure));
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <ResourceTable
        key={tab}
        label={COLLECTION_LABELS[tab].label}
        items={items}
        loading={loading}
        onOpen={(item) =>
          void perform(() => api<Resource>(`/${tab}/${item.id}`))
        }
        columns={fileColumns<Summary>(
          (item) => item.title,
          (item) => item.sizeBytes,
        )}
        actions={(item) => [
          { label: 'Duplica', run: () => void duplicate(item) },
          { label: 'Elimina', run: () => setDeleting(item) },
        ]}
      />
    </>
  );
}
