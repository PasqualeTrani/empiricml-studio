import { useState } from 'react';
import { ExtractFields } from './ExtractFields';
import { OperationFields } from './OperationFields';
import type {
  Connector,
  EtlDefinition,
  EtlNode,
  EtlOperation,
  SourceFile,
} from './types';

export function NodePanel({
  node,
  definition,
  catalog,
  connectors,
  files,
  onChange,
}: {
  node: EtlNode;
  definition: EtlDefinition;
  catalog: EtlOperation[];
  connectors: Connector[];
  files: SourceFile[];
  onChange: (definition: EtlDefinition) => void;
}) {
  const [source, setSource] = useState('');
  const [port, setPort] = useState<'left' | 'right' | 'input'>(
    node.operation === 'join' ? 'left' : 'input',
  );
  const operation = catalog.find((item) => item.operation === node.operation);
  const update = (values: Partial<EtlNode>) =>
    onChange({
      ...definition,
      nodes: definition.nodes.map((item) =>
        item.id === node.id ? { ...item, ...values } : item,
      ),
    });
  return (
    <aside className="etl-node-panel" aria-label="Configurazione nodo">
      <h2>{operation?.label}</h2>
      <label>
        Etichetta nodo
        <input
          value={node.label}
          onChange={(event) => update({ label: event.target.value })}
        />
      </label>
      <small>ID: {node.id}</small>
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
                    {item.label || item.operation} · {item.id.slice(0, 6)}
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
          <button
            type="button"
            disabled={!source}
            onClick={() => {
              const edges = definition.edges.filter(
                (edge) =>
                  edge.target !== node.id ||
                  node.operation === 'union' ||
                  edge.port !== port,
              );
              onChange({
                ...definition,
                edges: [
                  ...edges,
                  { id: crypto.randomUUID(), source, target: node.id, port },
                ],
              });
            }}
          >
            Collega
          </button>
          {definition.edges
            .filter((edge) => edge.target === node.id)
            .map((edge) => (
              <div className="etl-inline" key={edge.id}>
                <span>
                  {definition.nodes.find((item) => item.id === edge.source)
                    ?.label || edge.source.slice(0, 6)}{' '}
                  → {edge.port}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...definition,
                      edges: definition.edges.filter(
                        (item) => item.id !== edge.id,
                      ),
                    })
                  }
                >
                  Scollega
                </button>
              </div>
            ))}
        </fieldset>
      )}
      <button
        type="button"
        onClick={() =>
          onChange({
            ...definition,
            nodes: definition.nodes.filter((item) => item.id !== node.id),
            edges: definition.edges.filter(
              (edge) => edge.target !== node.id && edge.source !== node.id,
            ),
            output: definition.output === node.id ? null : definition.output,
          })
        }
      >
        Rimuovi nodo
      </button>
    </aside>
  );
}
