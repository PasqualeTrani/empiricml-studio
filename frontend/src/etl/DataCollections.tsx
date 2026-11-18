import { api, post } from '../api';
import {
  ResourceTable,
  megabytes,
  type ResourceColumn,
} from '../components/ResourceTable';
import { formatTimestamp } from '../components/formatTimestamp';
import { DashboardCollection } from '../dashboard/Collection';
import type { Dashboard } from '../dashboard/types';
import type { useProjectData } from './useProjectData';
import type { Etl, ProjectDataset } from './types';

type State = ReturnType<typeof useProjectData>;
const time = (value?: string | null) => (value ? Date.parse(value) : null);

export function DataCollections({
  state,
  onOpenDashboard,
}: {
  state: State;
  onOpenDashboard?: (item: Dashboard) => void;
}) {
  const perform = async (operation: () => Promise<unknown>) => {
    try {
      await operation();
      state.datasetRefreshed();
    } catch (error) {
      state.setError(String(error));
    }
  };
  const duplicate = (path: string) =>
    void perform(() => post(`${path}/copies`, undefined));
  const openEtl = (id: string) =>
    void perform(async () => state.onOpen(await api<Etl>(`/etls/${id}`)));
  const openDataset = (
    item: ProjectDataset,
    view: 'tree' | 'preview' = 'tree',
  ) => {
    state.setDatasetView(view);
    state.setEditingDataset(item);
  };
  const editDataset = (item: ProjectDataset) => {
    if (item.source.datascriptId)
      void state.openDatascript(String(item.source.datascriptId));
    else if (item.source.etlId) openEtl(String(item.source.etlId));
  };
  return (
    <>
      <div hidden={state.subTab !== 'connections'}>
        <ResourceTable
          loading={state.loading}
          label="Connessioni"
          items={state.connectors}
          onOpen={state.setEditingConnector}
          columns={[
            { label: 'Nome', value: (item) => item.name },
            { label: 'Descrizione', value: (item) => item.description },
            {
              label: 'Tipo Connettore',
              value: (item) =>
                state.catalog.find((c) => c.kind === item.kind)?.label ||
                item.kind,
            },
          ]}
          actions={(item) => [
            {
              label: 'Elimina',
              run: () =>
                state.setDeleting({
                  id: item.id,
                  name: item.name,
                  type: 'connettore',
                }),
            },
          ]}
        />
      </div>
      <div hidden={state.subTab !== 'datasets'}>
        <ResourceTable
          loading={state.loading}
          label="Dataset"
          items={state.datasets}
          onOpen={(item) => openDataset(item)}
          columns={datasetColumns}
          presentation={(item) => state.operations.presentation(item)}
          actions={(item) => [
            ...(state.operations.presentation(item).status === 'error' &&
            item.source.datascriptId
              ? [
                  {
                    label: 'Riprova',
                    run: () => {
                      void state.operations.generate(item);
                    },
                  },
                ]
              : []),
            {
              label: 'Anteprima dati',
              run: () => openDataset(item, 'preview'),
            },
            {
              label: 'Configurazione',
              run: () => state.setScheduling(item),
            },
            {
              label: 'Genera dati',
              disabled:
                item.origin === 'independent' ||
                ['queued', 'running'].includes(item.operation?.status || ''),
              run: () =>
                void perform(() =>
                  post(`/project-datasets/${item.id}/runs`, {}),
                ),
            },
            {
              label: 'Modifica',
              disabled: !item.source.datascriptId && !item.source.etlId,
              run: () => editDataset(item),
            },
            {
              label: 'Duplica',
              run: () => duplicate(`/project-datasets/${item.id}`),
            },
            {
              label: 'Schedula',
              disabled: item.origin === 'independent',
              run: () => state.setScheduling(item),
            },
            {
              label: 'Elimina',
              disabled: ['queued', 'running'].includes(
                item.operation?.status || '',
              ),
              run: () =>
                state.setDeleting({
                  id: item.id,
                  name: item.name,
                  type: 'Dataset',
                }),
            },
          ]}
        />
      </div>
      <div hidden={state.subTab !== 'etl'}>
        <ResourceTable
          loading={state.loading}
          label="ETL"
          items={state.etls}
          presentation={(item) =>
            state.operations.presentation(
              state.datasets.find(
                (dataset) => dataset.id === item.outputDatasetId,
              ),
            )
          }
          onOpen={(item) => openEtl(item.id)}
          columns={[
            { label: 'Nome', value: (item) => item.name },
            { label: 'Descrizione', value: (item) => item.description },
            {
              label: 'Creazione (UTC)',
              value: (item) => time(item.createdAt),
              render: (item) => formatTimestamp(item.createdAt),
            },
            {
              label: 'Ultimo Aggiornamento (UTC)',
              value: (item) => time(item.updatedAt),
              render: (item) => formatTimestamp(item.updatedAt),
            },
            {
              label: 'Schedulazione',
              value: (item) =>
                state.datasets.find((d) => d.id === item.outputDatasetId)
                  ?.datasetSettings?.cron || 'Manuale',
            },
          ]}
          actions={(item) => [
            { label: 'Modifica', run: () => openEtl(item.id) },
            { label: 'Duplica', run: () => duplicate(`/etls/${item.id}`) },
            {
              label: 'Schedula',
              run: () =>
                state.setScheduling(
                  state.datasets.find((d) => d.id === item.outputDatasetId) ||
                    null,
                ),
            },
            {
              label: 'Elimina',
              run: () =>
                state.setDeleting({
                  id: item.id,
                  name: item.name,
                  type: 'ETL',
                }),
            },
          ]}
        />
      </div>
      <div hidden={state.subTab !== 'dashboard'}>
        <DashboardCollection
          loading={state.loading}
          items={state.dashboards}
          onOpen={onOpenDashboard}
          onRefresh={state.datasetRefreshed}
          onDelete={(item) =>
            state.setDeleting({
              id: item.id,
              name: item.title,
              type: 'dashboard',
            })
          }
        />
      </div>
    </>
  );
}

const datasetColumns: ResourceColumn<ProjectDataset>[] = [
  { label: 'Nome', value: (item) => item.name },
  {
    label: 'Descrizione',
    value: (item) => item.description,
  },
  {
    label: 'Sorgente',
    value: (item) =>
      item.origin === 'datascript'
        ? 'Datascript'
        : item.origin === 'etl'
          ? 'ETL'
          : 'Indipendente',
  },
  {
    label: 'Creazione (UTC)',
    value: (item) => time(item.createdAt),
    render: (item) => formatTimestamp(item.createdAt),
  },
  {
    label: 'Ultimo Aggiornamento (UTC)',
    value: (item) => time(item.dataUpdatedAt),
    render: (item) => formatTimestamp(item.dataUpdatedAt),
  },
  {
    label: 'Schedulazione',
    value: (item) => item.datasetSettings?.cron || 'Manuale',
  },
  {
    label: 'Partizionato',
    value: (item) =>
      item.datasetSettings?.partitionMode &&
      item.datasetSettings.partitionMode !== 'none'
        ? 'True'
        : 'False',
  },
  {
    label: 'Dimensione (MB)',
    value: (item) => item.sizeBytes,
    render: (item) => megabytes(item.sizeBytes),
  },
];
