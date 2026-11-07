import { CustomFunctionFields } from './CustomFunctionFields';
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
  inputLabels = {},
  onClose,
  onConfirm,
}: {
  node: EtlNode;
  inputLabels?: Record<string, string>;
  schema?: EtlNodeSchema;
  catalog: EtlOperation[];
  datasets: ProjectDataset[];
  onClose: () => void;
  onConfirm: (node: EtlNode) => void;
}) {
  const [local, setLocal] = useState<EtlNode>(() => structuredClone(node));
  const [validated, setValidated] = useState<string | null>(null);
  const [confirmationError, setConfirmationError] = useState('');
  const operation = catalog.find((item) => item.operation === local.operation);
  const title = operation?.label || local.label || local.operation;

  return (
    <CanvasDialog
      title={title}
      onClose={onClose}
      onConfirm={() => {
        if (
          local.operation === 'custom_function' &&
          validated !== local.parameters.code
        ) {
          setConfirmationError('Correggi il codice e attendi la validazione.');
          return;
        }
        onConfirm({ ...local, configured: true });
      }}
    >
      <div className="etl-form">
        {confirmationError && <p role="alert">{confirmationError}</p>}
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
        {local.operation === 'custom_function' ? (
          <CustomFunctionFields
            values={local.parameters}
            labels={inputLabels}
            onValidated={setValidated}
            onChange={(parameters) => {
              setConfirmationError('');
              setLocal({ ...local, parameters });
            }}
          />
        ) : local.operation === 'extract' ? (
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
