import { Database, GitBranch, Plus, Table2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, post } from '../api';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ConnectorForm } from './ConnectorForm';
import { ConnectionCard, DatasetCard, EtlCard } from './DataCards';
import { DatasetForm } from './DatasetForm';
import type { Connector, ConnectorCatalog, Etl, ProjectDataset } from './types';

export type DataSubTab = 'connections' | 'datasets' | 'etl';

const subTabs: { id: DataSubTab; label: string; icon: typeof Database }[] = [
  { id: 'connections', label: 'Connessioni', icon: Database },
  { id: 'datasets', label: 'Dataset', icon: Table2 },
  { id: 'etl', label: 'ETL', icon: GitBranch },
];

interface ProjectDataProps {
  projectId: string;
  initialSubTab?: DataSubTab;
  onOpen: (etl: Etl) => void;
  onRefresh?: () => void | Promise<void>;
}

function useProjectData({
  projectId,
  initialSubTab = 'connections',
  onOpen,
  onRefresh,
}: ProjectDataProps) {
  const [subTab, setSubTab] = useState<DataSubTab>(initialSubTab);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const [etls, setEtls] = useState<Etl[]>([]);
  const [catalog, setCatalog] = useState<ConnectorCatalog[]>([]);
  const [editingConnector, setEditingConnector] = useState<
    Connector | 'new' | null
  >(null);
  const [editingDataset, setEditingDataset] = useState<
    ProjectDataset | 'new' | null
  >(null);
  const [deleting, setDeleting] = useState<{
    id: string;
    name: string;
    type: 'connettore' | 'Dataset' | 'ETL';
  } | null>(null);
  const [statuses, setStatuses] = useState<Record<string, 'active' | 'error'>>(
    {},
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  const loadCatalog = useCallback(() => {
    void api<ConnectorCatalog[]>('/connector-catalog')
      .then(setCatalog)
      .catch((failure) => setError(String(failure)));
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useProjectResources(projectId, revision, {
    setConnectors,
    setDatasets,
    setEtls,
    setError,
  });

  async function createEtl() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await post<Etl>(`/projects/${projectId}/etls`, {
        name: 'Nuovo ETL',
      });
      onOpen(created);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }

  const counts: Record<DataSubTab, number> = {
    connections: connectors.length,
    datasets: datasets.length,
    etl: etls.length,
  };

  const activeDataset =
    editingDataset && editingDataset !== 'new'
      ? datasets.find((d) => d.id === editingDataset.id) || editingDataset
      : undefined;

  return {
    projectId,
    onOpen,
    onRefresh,
    subTab,
    setSubTab,
    connectors,
    datasets,
    etls,
    catalog,
    editingConnector,
    setEditingConnector,
    editingDataset,
    setEditingDataset,
    deleting,
    setDeleting,
    statuses,
    setStatuses,
    error,
    busy,
    setRevision,
    createEtl,
    counts,
    activeDataset,
  };
}

export function ProjectData(props: ProjectDataProps) {
  const state = useProjectData(props);
  const {
    onOpen,
    subTab,
    setSubTab,
    datasets,
    etls,
    setEditingConnector,
    setEditingDataset,
    setDeleting,
    error,
    busy,
    createEtl,
    counts,
  } = state;
  return (
    <section className="etl-project-section px-5 lg:px-8 py-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-ink-900 border border-ink-700 max-w-full"
          role="tablist"
          aria-label="Risorse Data"
        >
          {subTabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-sm font-medium transition ${
                  active
                    ? 'bg-ink-700 text-slate-100 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={15} />
                <span>{t.label}</span>
                <span
                  className={`chip ${
                    active
                      ? 'bg-teal-500/20 text-teal-300'
                      : 'bg-ink-700 text-slate-500'
                  }`}
                >
                  {counts[t.id]}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (subTab === 'connections') setEditingConnector('new');
            else if (subTab === 'datasets') setEditingDataset('new');
            else void createEtl();
          }}
          className="btn-primary primary-action group"
        >
          <Plus
            size={16}
            className="transition group-hover:rotate-90 duration-300"
          />
          {subTab === 'connections'
            ? 'Nuova connessione'
            : subTab === 'datasets'
              ? 'Nuovo dataset'
              : 'Nuovo ETL'}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-error mb-4">
          {error}
        </p>
      )}
      <ConnectionCollection state={state} />
      <DatasetCollection state={state} />

      {subTab === 'etl' && (
        <div className="animate-fade-in">
          {etls.length === 0 ? (
            <div className="card p-12 text-center">
              <GitBranch size={32} className="mx-auto text-slate-600 mb-3" />
              <h3 className="text-slate-300 font-medium">Nessun ETL</h3>
              <p className="text-sm text-slate-500 mt-1">
                Costruisci una pipeline di trasformazione dai tuoi dataset.
              </p>
            </div>
          ) : (
            <div className="etl-resource-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {etls.map((etl) => (
                <EtlCard
                  key={etl.id}
                  etl={etl}
                  datasets={datasets}
                  onSelect={() => onOpen(etl)}
                  onDelete={() =>
                    setDeleting({
                      id: etl.id,
                      name: etl.name,
                      type: 'ETL',
                    })
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}
      <DataForms state={state} />

      <DeleteDataResource state={state} />
    </section>
  );
}

function ConnectionCollection({
  state,
}: {
  state: Pick<
    ReturnType<typeof useProjectData>,
    | 'subTab'
    | 'connectors'
    | 'catalog'
    | 'statuses'
    | 'setEditingConnector'
    | 'setDeleting'
  >;
}) {
  const {
    subTab,
    connectors,
    catalog,
    statuses,
    setEditingConnector,
    setDeleting,
  } = state;
  return (
    <>
      {subTab === 'connections' && (
        <div className="animate-fade-in">
          {connectors.length === 0 ? (
            <div className="card p-12 text-center">
              <Database size={32} className="mx-auto text-slate-600 mb-3" />
              <h3 className="text-slate-300 font-medium">
                Nessuna connessione
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Crea una connessione per iniziare a importare dati.
              </p>
            </div>
          ) : (
            <div className="etl-resource-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {connectors.map((conn) => (
                <ConnectionCard
                  key={conn.id}
                  connector={conn}
                  label={
                    catalog.find((c) => c.kind === conn.kind)?.label ||
                    conn.kind
                  }
                  status={statuses[conn.id] || 'active'}
                  onSelect={() => setEditingConnector(conn)}
                  onDelete={() =>
                    setDeleting({
                      id: conn.id,
                      name: conn.name,
                      type: 'connettore',
                    })
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function DatasetCollection({
  state,
}: {
  state: Pick<
    ReturnType<typeof useProjectData>,
    | 'subTab'
    | 'datasets'
    | 'connectors'
    | 'etls'
    | 'setEditingDataset'
    | 'setDeleting'
  >;
}) {
  const { subTab, datasets, connectors, etls, setEditingDataset, setDeleting } =
    state;
  return (
    <>
      {subTab === 'datasets' && (
        <div className="animate-fade-in">
          {datasets.length === 0 ? (
            <div className="card p-12 text-center">
              <Table2 size={32} className="mx-auto text-slate-600 mb-3" />
              <h3 className="text-slate-300 font-medium">Nessun dataset</h3>
              <p className="text-sm text-slate-500 mt-1">
                Crea un Dataset da un connettore oppure esegui un ETL.
              </p>
            </div>
          ) : (
            <div className="etl-resource-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {datasets.map((ds) => {
                const sourceName =
                  ds.origin === 'connector'
                    ? connectors.find((c) => c.id === ds.source.connectorId)
                        ?.name || 'Da connettore'
                    : etls.find((e) => e.id === ds.source.etlId)?.name ||
                      'Da ETL';
                return (
                  <DatasetCard
                    key={ds.id}
                    dataset={ds}
                    sourceName={sourceName}
                    onSelect={() => setEditingDataset(ds)}
                    onDelete={() =>
                      setDeleting({
                        id: ds.id,
                        name: ds.name,
                        type: 'Dataset',
                      })
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function DataForms({ state }: { state: ReturnType<typeof useProjectData> }) {
  const {
    editingConnector,
    projectId,
    catalog,
    setEditingConnector,
    setStatuses,
    setRevision,
    onRefresh,
    editingDataset,
    connectors,
    activeDataset,
    setEditingDataset,
    onOpen,
  } = state;
  return (
    <>
      {editingConnector && (
        <ConnectorForm
          projectId={projectId}
          catalog={catalog}
          initial={editingConnector === 'new' ? undefined : editingConnector}
          onClose={() => setEditingConnector(null)}
          onTested={(id, status) =>
            setStatuses((prev) => ({ ...prev, [id]: status }))
          }
          onSaved={() => {
            setEditingConnector(null);
            setRevision((r) => r + 1);
            void onRefresh?.();
          }}
        />
      )}

      {editingDataset && (
        <DatasetForm
          projectId={projectId}
          connectors={connectors}
          initial={activeDataset}
          onClose={() => setEditingDataset(null)}
          onRefreshed={() => {
            setRevision((r) => r + 1);
            void onRefresh?.();
          }}
          onOpenEtl={(etl) => {
            setEditingDataset(null);
            onOpen(etl);
          }}
          onSaved={() => {
            setEditingDataset(null);
            setRevision((r) => r + 1);
            void onRefresh?.();
          }}
        />
      )}
    </>
  );
}

function useProjectResources(
  projectId: string,
  revision: number,
  {
    setConnectors,
    setDatasets,
    setEtls,
    setError,
  }: {
    setConnectors: (items: Connector[]) => void;
    setDatasets: (items: ProjectDataset[]) => void;
    setEtls: (items: Etl[]) => void;
    setError: (message: string) => void;
  },
) {
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refreshAll() {
      if (loading) return;
      loading = true;
      try {
        const opts = { signal: controller.signal };
        const [c, d, e] = await Promise.all([
          api<Connector[]>(`/projects/${projectId}/connectors`, opts),
          api<ProjectDataset[]>(`/projects/${projectId}/datasets`, opts),
          api<Etl[]>(`/projects/${projectId}/etls`, opts),
        ]);
        if (!controller.signal.aborted) {
          setConnectors(c);
          setDatasets(d);
          setEtls(e);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(String(failure));
      } finally {
        loading = false;
      }
    }
    void refreshAll();
    const timer = setInterval(() => void refreshAll(), 1500);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [projectId, revision, setConnectors, setDatasets, setEtls, setError]);
}

function DeleteDataResource({
  state,
}: {
  state: ReturnType<typeof useProjectData>;
}) {
  const { deleting, setDeleting, setRevision, onRefresh } = state;
  return (
    <ConfirmDeleteModal
      isOpen={!!deleting}
      itemName={deleting?.name || ''}
      itemType={deleting?.type || 'connettore'}
      title={
        deleting?.type === 'Dataset' ? 'Elimina Dataset' : 'Elimina risorsa'
      }
      warningMessage="Le dipendenze in uso impediscono la cancellazione."
      onCancel={() => setDeleting(null)}
      onConfirm={async () => {
        if (!deleting) return;
        await api(`/records/${deleting.id}`, { method: 'DELETE' });
        setDeleting(null);
        setRevision((r) => r + 1);
        await onRefresh?.();
      }}
    />
  );
}
