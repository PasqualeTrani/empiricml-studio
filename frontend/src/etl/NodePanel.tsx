import { useState } from 'react';
import { CanvasDialog } from '../components/CanvasDialog';
import { ExtractFields } from './ExtractFields';
import { OperationFields } from './OperationFields';
import type {
  ProjectDataset,
  EtlNode,
  EtlOperation,
  EtlNodeSchema,
} from './types';

export function NodePanel({
  node,
  catalog,
  datasets,
  schema,
  connected = true,
  onClose,
  onConfirm,
}: {
  node: EtlNode;
  schema?: EtlNodeSchema;
  connected?: boolean;
  catalog: EtlOperation[];
  datasets: ProjectDataset[];
  onClose: () => void;
  onConfirm: (node: EtlNode) => void;
}) {
  const [local, setLocal] = useState<EtlNode>(() => structuredClone(node));
  const operation = catalog.find((item) => item.operation === local.operation);
  const title = operation?.label || local.label || local.operation;

  if (!connected)
    return (
      <CanvasDialog title={title} onClose={onClose}>
        <p role="alert">
          {node.operation === 'join'
            ? 'Collega un ingresso sinistro e un ingresso destro prima di configurare il nodo.'
            : node.operation === 'union'
              ? 'Collega almeno due ingressi prima di configurare il nodo.'
              : 'Collega un ingresso prima di configurare il nodo.'}
        </p>
      </CanvasDialog>
    );
  return (
    <CanvasDialog
      title={title}
      onClose={onClose}
      onConfirm={() => onConfirm({ ...local, configured: true })}
    >
      <div className="etl-form">
        <label>
          Etichetta nodo
          <input
            value={local.label}
            onChange={(event) =>
              setLocal({ ...local, label: event.target.value })
            }
          />
        </label>
        {local.operation === 'extract' ? (
          <ExtractFields
            values={local.parameters}
            datasets={datasets}
            onChange={(parameters) => setLocal({ ...local, parameters })}
          />
        ) : (
          <OperationFields
            schema={schema}
            fields={operation?.fields || []}
            values={local.parameters}
            onChange={(parameters) => setLocal({ ...local, parameters })}
          />
        )}
      </div>
    </CanvasDialog>
  );
}
