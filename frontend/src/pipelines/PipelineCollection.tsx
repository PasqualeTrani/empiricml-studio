import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../api';
import { ResourceTable } from '../components/ResourceTable';
import { ResourceWindow } from '../components/ResourceWindow';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { PipelineEditor } from './PipelineEditor';
import { activeRun, type Pipeline } from './types';

export function PipelineCollection({ projectId }: { projectId: string }) {
  const [editing, setEditing] = useState<Pipeline | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Pipeline | null>(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { items, error } = usePipelineCollection(projectId, refresh);
  const close = () => {
    setEditing(null);
    setRefresh((n) => n + 1);
  };
  const trigger = useRef<HTMLElement | null>(null);
  const open = (item: Pipeline | 'new') => {
    trigger.current = document.activeElement as HTMLElement;
    setEditing(item);
  };
  return (
    <section className="resource-collection">
      <div className="resource-collection-header">
        <h2>Pipeline</h2>
        <button
          className="btn-primary new-experiment-action"
          onClick={() => open('new')}
        >
          <Plus className="new-experiment-plus" size={16} /> Pipeline
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <ResourceTable
        label="Pipeline"
        items={items}
        onOpen={open}
        presentation={pipelinePresentation}
        columns={pipelineColumns}
        actions={(p) => [{ label: 'Elimina', run: () => setDeleting(p) }]}
      />
      {editing && (
        <ResourceWindow
          title="Pipeline"
          busy={busy}
          returnFocus={trigger.current}
          onClose={close}
        >
          <PipelineEditor
            projectId={projectId}
            initial={editing === 'new' ? undefined : editing}
            onBusyChange={setBusy}
            onClose={close}
            onLaunched={close}
          />
        </ResourceWindow>
      )}
      <ConfirmDeleteModal
        isOpen={!!deleting}
        title="Elimina Pipeline"
        itemType="pipeline"
        itemName={deleting?.name || ''}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await api(`/pipelines/${deleting.id}`, { method: 'DELETE' });
          setDeleting(null);
          setRefresh((n) => n + 1);
        }}
      />
    </section>
  );
}

function usePipelineCollection(projectId: string, refresh: number) {
  const [items, setItems] = useState<Pipeline[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    async function poll() {
      try {
        const values = await api<Pipeline[]>(
          `/projects/${projectId}/pipelines`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setItems(values);
          setError('');
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(String(failure));
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void poll(), 2000);
    }
    let timer: ReturnType<typeof setTimeout>;
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [projectId, refresh]);
  return { items, error };
}

const pipelineColumns: import('../components/ResourceTable').ResourceColumn<Pipeline>[] =
  [
    { label: 'Nome', value: (p) => p.name },
    { label: 'Descrizione', value: (p) => p.description },
    { label: 'Dataset di Training', value: (p) => p.datasetName },
    {
      label: 'Transformers',
      value: (p) => p.configuration.steps.map((s) => s.transformer).join(', '),
    },
    {
      label: 'Features',
      value: (p) => p.configuration.features.join(', '),
    },
    { label: 'Algoritmo', value: (p) => p.configuration.modelAlgorithm },
    {
      label: 'Trasformazione Target',
      value: (p) => p.configuration.targetTransform || 'Originale',
    },
    {
      label: 'Schedulazione',
      value: (p) => (p.cron ? `${p.cron} UTC` : 'Manuale'),
    },
  ];

function pipelinePresentation(
  p: Pipeline,
): import('../hooks/resourceOperations').Presentation {
  if (activeRun(p.operation?.status)) return { status: 'loading' };
  if (p.operation?.error) return { status: 'error', error: p.operation.error };
  return { status: 'ready' };
}
