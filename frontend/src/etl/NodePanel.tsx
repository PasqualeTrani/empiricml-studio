import type { Pipeline } from '../pipelines/types';
import { PipelineFields, pipelineIssue } from './PipelineFields';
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
  pipelines = [],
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
  pipelines?: Pipeline[];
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
        const issue = confirmationIssue(local, validated, pipelines, schema);
        if (issue) {
          setConfirmationError(issue);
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
        ) : local.operation === 'pipeline' ? (
          <PipelineFields
            values={local.parameters}
            pipelines={pipelines}
            schema={schema}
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

function confirmationIssue(
  node: EtlNode,
  validated: string | null,
  pipelines: Pipeline[],
  schema?: EtlNodeSchema,
) {
  if (
    node.operation === 'custom_function' &&
    validated !== node.parameters.code
  )
    return 'Correggi il codice e attendi la validazione.';
  return node.operation === 'pipeline'
    ? pipelineIssue(node.parameters, pipelines, schema)
    : '';
}
