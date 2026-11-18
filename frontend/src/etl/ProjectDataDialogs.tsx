import { ResourceWindow } from '../components/ResourceWindow';
import { DatasetPreview } from './DatasetPreview';
import { DatasetConfiguration } from './DatasetConfiguration';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ConnectorForm } from './ConnectorForm';
import { DatasetForm } from './DatasetForm';
import type { useProjectData } from './useProjectData';

type DataFormsState = ReturnType<typeof useProjectData>;

export function DataForms({ state }: { state: DataFormsState }) {
  const {
    editingConnector,
    projectId,
    catalog,
    closeConnector,
    connectorTested,
    connectorSaved,
    editingDataset,
    activeDataset,
    closeDataset,
  } = state;
  return (
    <>
      {editingConnector && (
        <ConnectorForm
          projectId={projectId}
          catalog={catalog}
          initial={editingConnector === 'new' ? undefined : editingConnector}
          onClose={closeConnector}
          onTested={connectorTested}
          onSaved={connectorSaved}
        />
      )}

      {editingDataset &&
        activeDataset &&
        (state.datasetView === 'preview' ? (
          <DatasetPreview dataset={activeDataset} onClose={closeDataset} />
        ) : (
          <ResourceWindow compact title="Dataset" onClose={closeDataset}>
            <DatasetForm key={activeDataset.id} initial={activeDataset} />
          </ResourceWindow>
        ))}
      {state.scheduling && (
        <DatasetConfiguration
          dataset={state.scheduling}
          onClose={() => state.setScheduling(null)}
          onSaved={() => {
            state.setScheduling(null);
            state.datasetRefreshed();
          }}
        />
      )}
    </>
  );
}

export function DeleteDataResource({
  state,
}: {
  state: Pick<
    ReturnType<typeof useProjectData>,
    'deleting' | 'cancelDeletion' | 'confirmDeletion'
  >;
}) {
  const { deleting, cancelDeletion, confirmDeletion } = state;
  return (
    <ConfirmDeleteModal
      isOpen={!!deleting}
      itemName={deleting?.name || ''}
      itemType={deleting?.type || 'connettore'}
      title={
        deleting?.type === 'Dataset' ? 'Elimina Dataset' : 'Elimina risorsa'
      }
      warningMessage={
        deleting?.type === 'ETL'
          ? 'L’ETL verrà eliminato. Dataset e partizioni resteranno disponibili senza aggiornamento automatico.'
          : 'Le dipendenze in uso impediscono la cancellazione.'
      }
      onCancel={cancelDeletion}
      onConfirm={confirmDeletion}
    />
  );
}
