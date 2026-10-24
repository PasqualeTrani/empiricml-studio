import { useState } from 'react';
import { ExtractFields } from './ExtractFields';
import { OperationFields } from './OperationFields';
import {
  connectNodes,
  nodeDisplayName,
  swapJoinInputs,
  withResolvedOutput,
} from './etlGraphHelpers';
import type {
  Connector,
  EtlDefinition,
  EtlEdge,
  EtlNode,
  EtlOperation,
  SourceFile,
} from './types';

const PORT_LABELS: Record<EtlEdge['port'], string> = {
  left: 'Sinistro',
  right: 'Destro',
  input: 'Ingresso',
};

export function NodePanel({
  node,
  definition,
  catalog,
  connectors,
  files,
  onChange,
  onPreview,
}: {
  node: EtlNode;
  definition: EtlDefinition;
  catalog: EtlOperation[];
  connectors: Connector[];
  files: SourceFile[];
  onChange: (definition: EtlDefinition) => void;
  onPreview?: () => void;
}) {
  const [source, setSource] = useState('');
  const [port, setPort] = useState<'left' | 'right' | 'input'>(
    node.operation === 'join' ? 'left' : 'input',
  );
  const operation = catalog.find((item) => item.operation === node.operation);
  const incoming = definition.edges.filter((edge) => edge.target === node.id);
  const update = (values: Partial<EtlNode>) =>
    onChange({
      ...definition,
      nodes: definition.nodes.map((item) =>
        item.id === node.id ? { ...item, ...values } : item,
      ),
    });

  return (
    <aside className="etl-node-panel" aria-label="Configurazione nodo">
      <div className="etl-node-panel-header">
        <h2>{operation?.label || node.label || node.operation}</h2>
        {definition.output === node.id && (
          <span className="etl-node-badge etl-badge-output">Output finale</span>
        )}
      </div>
      <label>
        Etichetta nodo
        <input
          value={node.label}
          onChange={(event) => update({ label: event.target.value })}
        />
      </label>
      {node.operation === 'extract' ? (
        <ExtractFields
          values={node.parameters}
          connectors={connectors}
          files={files}
          onChange={(parameters) => update({ parameters })}
        />
      ) : (
        <OperationFields
          fields={operation?.fields || []}
          values={node.parameters}
          onChange={(parameters) => update({ parameters })}
        />
      )}
      {node.operation !== 'extract' && (
        <fieldset>
          <legend>Collega ingressi</legend>
          <label>
            Nodo sorgente
            <select
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              <option value="">Scegli nodo</option>
              {definition.nodes
                .filter((item) => item.id !== node.id)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {nodeDisplayName(item)}
                  </option>
                ))}
            </select>
          </label>
          {node.operation === 'join' && (
            <label>
              Ingresso
              <select
                value={port}
                onChange={(event) =>
                  setPort(event.target.value as 'left' | 'right')
                }
              >
                <option value="left">Sinistro</option>
                <option value="right">Destro</option>
              </select>
            </label>
          )}
          <div className="etl-inline">
            <button
              type="button"
              disabled={!source}
              onClick={() =>
                onChange(connectNodes(definition, source, node.id, port))
              }
            >
              Collega
            </button>
            {node.operation === 'join' && incoming.length > 0 && (
              <button
                type="button"
                onClick={() => onChange(swapJoinInputs(definition, node.id))}
              >
                Inverti ingressi
              </button>
            )}
          </div>
          {incoming.map((edge) => {
            const sourceNode = definition.nodes.find(
              (item) => item.id === edge.source,
            );
            return (
              <div className="etl-inline" key={edge.id}>
                <span>
                  {nodeDisplayName(sourceNode)} → {PORT_LABELS[edge.port]}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange(
                      withResolvedOutput({
                        ...definition,
                        edges: definition.edges.filter(
                          (item) => item.id !== edge.id,
                        ),
                      }),
                    )
                  }
                >
                  Scollega
                </button>
              </div>
            );
          })}
        </fieldset>
      )}
      <div className="etl-node-panel-actions">
        {onPreview && (
          <button type="button" onClick={onPreview}>
            Simula fino a questo nodo
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            onChange(
              withResolvedOutput({
                ...definition,
                nodes: definition.nodes.filter((item) => item.id !== node.id),
                edges: definition.edges.filter(
                  (edge) => edge.target !== node.id && edge.source !== node.id,
                ),
                output:
                  definition.output === node.id ? null : definition.output,
              }),
            )
          }
        >
          Rimuovi nodo
        </button>
      </div>
    </aside>
  );
}
