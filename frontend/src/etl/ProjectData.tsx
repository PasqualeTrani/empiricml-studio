import { Create as CreateDatascript } from '../datascripts/Create';
import { Editor as DatascriptEditor } from '../datascripts/Editor';
import { api } from '../api';
import type { ProjectDataset } from './types';
import { CreateDashboard } from '../dashboard/Collection';
import {
  Database,
  GitBranch,
  Plus,
  Table2,
  LayoutDashboard,
} from 'lucide-react';
import { DataCollections } from './DataCollections';
import { ResourceWindow } from '../components/ResourceWindow';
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
  datasets: 'Nuovo Dataset',
  etl: 'Nuovo ETL',
  dashboard: 'Nuova dashboard',
};

export function ProjectData(props: ProjectDataProps) {
  const state = useProjectData(props);
  const {
    subTab,
    setSubTab,
    setEditingConnector,
    setEditingDataset,
    error,
    busy,
    createEtl,
  } = state;
  return (
    <section className="etl-project-section resource-collection">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="text-xl font-semibold">
          {subTabs.find((tab) => tab.id === subTab)?.label}
        </h2>
        {
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (subTab === 'connections') setEditingConnector('new');
              else if (subTab === 'datasets') state.setCreatingDatascript(true);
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
        }
      </div>

      {error && (
        <p role="alert" className="text-xs text-error mb-4">
          {error}
        </p>
      )}
      {state.creatingDatascript && (
        <CreateDatascript
          projectId={props.projectId}
          connectors={state.connectors}
          onClose={() => state.setCreatingDatascript(false)}
          onComplete={() => {
            state.setCreatingDatascript(false);
            setSubTab('datasets');
            state.datasetRefreshed();
          }}
          onOpen={(item, error) => {
            state.setDatascriptError(error);
            state.setCreatingDatascript(false);
            state.setEditingDatascript(item);
          }}
        />
      )}
      {state.editingDatascript && (
        <ResourceWindow
          title="Datascript"
          onClose={() => {
            state.setEditingDatascript(null);
            state.datasetRefreshed();
          }}
        >
          <DatascriptEditor
            key={state.editingDatascript.id}
            initial={state.editingDatascript}
            initialError={state.datascriptError}
            connectors={state.connectors}
            onClose={() => {
              state.setEditingDatascript(null);
              state.datasetRefreshed();
            }}
            onDataset={(id) => {
              void api<ProjectDataset>(`/project-datasets/${id}`).then(
                (item) => {
                  state.setEditingDatascript(null);
                  setEditingDataset(item);
                },
                (failure) => state.setError(String(failure)),
              );
            }}
          />
        </ResourceWindow>
      )}
      <DataCollections state={state} onOpenDashboard={props.onOpenDashboard} />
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
