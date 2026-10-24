import { useState } from 'react';
import { CanvasDialog } from '../components/CanvasDialog';
import { ExtractFields } from './ExtractFields';
import { OperationFields } from './OperationFields';
import type { Connector, EtlNode, EtlOperation, SourceFile } from './types';

export function NodePanel({
  node,
  catalog,
  connectors,
  files,
  onClose,
  onConfirm,
}: {
  node: EtlNode;
  catalog: EtlOperation[];
  connectors: Connector[];
  files: SourceFile[];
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
      onConfirm={() => onConfirm(local)}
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
            connectors={connectors}
            files={files}
            onChange={(parameters) => setLocal({ ...local, parameters })}
          />
        ) : (
          <OperationFields
            fields={operation?.fields || []}
            values={local.parameters}
            onChange={(parameters) => setLocal({ ...local, parameters })}
          />
        )}
      </div>
    </CanvasDialog>
  );
}
