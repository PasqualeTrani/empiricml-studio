import { DashboardCollection, CreateDashboard } from '../dashboard/Collection';
import {
  Database,
  GitBranch,
  Plus,
  Table2,
  LayoutDashboard,
} from 'lucide-react';
import { ConnectionCard, DatasetCard, EtlCard } from './DataCards';
import { DataForms, DeleteDataResource } from './ProjectDataDialogs';
import {
  useProjectData,
  type DataSubTab,
  type ProjectDataProps,
} from './useProjectData';

export type { DataSubTab } from './useProjectData';

const subTabs: { id: DataSubTab; label: string; icon: typeof Database }[] = [
  { id: 'connections', label: 'Connessioni', icon: Database },
  { id: 'datasets', label: 'Dataset', icon: Table2 },
  { id: 'etl', label: 'ETL', icon: GitBranch },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

const createLabels = {
  connections: 'Nuova connessione',
  datasets: 'Nuovo dataset',
  etl: 'Nuovo ETL',
  dashboard: 'Nuova dashboard',
};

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
            else if (subTab === 'etl') void createEtl();
            else state.setCreatingDashboard(true);
          }}
          className="btn-primary primary-action group"
        >
          <Plus
            size={16}
            className="transition group-hover:rotate-90 duration-300"
          />
          {createLabels[subTab]}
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
      {subTab === 'dashboard' && (
        <DashboardCollection
          items={state.dashboards}
          datasets={datasets}
          onOpen={props.onOpenDashboard}
          onDelete={(item) =>
            setDeleting({ id: item.id, name: item.title, type: 'dashboard' })
          }
        />
      )}
      {state.creatingDashboard && (
        <CreateDashboard
          projectId={props.projectId}
          onOpen={(item) => props.onOpenDashboard?.(item)}
          onClose={() => state.setCreatingDashboard(false)}
        />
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
