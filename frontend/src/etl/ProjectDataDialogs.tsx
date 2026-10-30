import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { ConnectorForm } from './ConnectorForm';
import { DatasetForm } from './DatasetForm';
import type { ComponentProps } from 'react';
import type { useProjectData } from './useProjectData';

type ConnectorFormProps = ComponentProps<typeof ConnectorForm>;
type DatasetFormProps = ComponentProps<typeof DatasetForm>;

interface DataFormsState {
  projectId: string;
  catalog: ConnectorFormProps['catalog'];
  editingConnector: ConnectorFormProps['initial'] | 'new' | null;
  connectors: DatasetFormProps['connectors'];
  editingDataset: DatasetFormProps['initial'] | 'new' | null;
  activeDataset: DatasetFormProps['initial'];
  closeConnector: ConnectorFormProps['onClose'];
  connectorTested: ConnectorFormProps['onTested'];
  connectorSaved: ConnectorFormProps['onSaved'];
  closeDataset: DatasetFormProps['onClose'];
  datasetRefreshed: DatasetFormProps['onRefreshed'];
  openDatasetEtl: DatasetFormProps['onOpenEtl'];
  datasetSaved: DatasetFormProps['onSaved'];
}

export function DataForms({ state }: { state: DataFormsState }) {
  const {
    editingConnector,
    projectId,
    catalog,
    closeConnector,
    connectorTested,
    connectorSaved,
    editingDataset,
    connectors,
    activeDataset,
    closeDataset,
    datasetRefreshed,
    openDatasetEtl,
    datasetSaved,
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

      {editingDataset && (
        <DatasetForm
          projectId={projectId}
          connectors={connectors}
          initial={activeDataset}
          onClose={closeDataset}
          onRefreshed={datasetRefreshed}
          onOpenEtl={openDatasetEtl}
          onSaved={datasetSaved}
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
