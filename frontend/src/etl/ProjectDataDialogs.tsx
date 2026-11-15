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
    openDatasetEtl,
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

      {editingDataset && activeDataset && (
        <DatasetForm
          initial={activeDataset}
          onClose={closeDataset}
          onOpenEtl={openDatasetEtl}
          onOpenDatascript={(id) => {
            closeDataset();
            void state.openDatascript(id);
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
      warningMessage="Le dipendenze in uso impediscono la cancellazione."
      onCancel={cancelDeletion}
      onConfirm={confirmDeletion}
    />
  );
}
