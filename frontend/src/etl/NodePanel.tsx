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
  onClose,
  onConfirm,
}: {
  node: EtlNode;
  schema?: EtlNodeSchema;
  catalog: EtlOperation[];
  datasets: ProjectDataset[];
  onClose: () => void;
  onConfirm: (node: EtlNode) => void;
}) {
  const [local, setLocal] = useState<EtlNode>(() => structuredClone(node));
  const operation = catalog.find((item) => item.operation === local.operation);
  const title = operation?.label || local.label || local.operation;

  return (
    <CanvasDialog
      title={title}
      onClose={onClose}
      onConfirm={() => onConfirm({ ...local, configured: true })}
    >
      <div className="etl-form">
        {schema?.issue && <p role="alert">{schema.issue}</p>}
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
