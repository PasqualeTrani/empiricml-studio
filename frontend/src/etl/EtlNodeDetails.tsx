import { formatEtlError } from './etlGraphHelpers';
import { nodeDetails } from './nodeSummary';
import { NodeTooltip } from './NodeTooltip';

import type { useEtlDiagram } from './useEtlDiagram';
export function EtlNodeDetails({
  state,
  pipelines = [],
}: {
  pipelines?: import('../pipelines/types').Pipeline[];
  state: Pick<
    ReturnType<typeof useEtlDiagram>,
    | 'contextMenu'
    | 'hoveredNodeId'
    | 'focusedNodeId'
    | 'definition'
    | 'catalog'
    | 'datasets'
    | 'geometry'
    | 'previewNodeId'
    | 'schemas'
  >;
}) {
  const {
    contextMenu,
    hoveredNodeId,
    focusedNodeId,
    definition,
    catalog,
    datasets,
    geometry,
    previewNodeId,
    schemas,
  } = state;
  const detailsNodeId = focusedNodeId || hoveredNodeId;
  const hoveredNode =
    !contextMenu && detailsNodeId
      ? definition.nodes.find((item) => item.id === detailsNodeId)
      : undefined;
  const hoveredOperation = hoveredNode
    ? catalog.find((item) => item.operation === hoveredNode.operation)
    : undefined;
  const custom = hoveredNode?.operation === 'custom_function';
  const hoveredDetails =
    hoveredNode && !custom
      ? nodeDetails(hoveredNode, hoveredOperation, datasets, pipelines)
      : [];

  return (
    <>
      {hoveredNode && (
        <NodeTooltip
          position={hoveredNode.position}
          nodeWidth={geometry[hoveredNode.id]?.width || 140}
          label={`Dettagli ${hoveredNode.label || hoveredOperation?.label || hoveredNode.operation}`}
        >
          <div className="etl-node-tooltip-header">
            <strong>
              {hoveredNode.label ||
                hoveredOperation?.label ||
                hoveredNode.operation}
            </strong>
            <span className="etl-node-tooltip-op">
              {custom
                ? 'Funzione custom'
                : hoveredOperation?.label || hoveredNode.operation}
            </span>
          </div>
          {!custom && (
            <>
              <NodeStatus
                node={hoveredNode}
                output={definition.output}
                previewNodeId={previewNodeId}
                issue={formatEtlError(
                  schemas[hoveredNode.id]?.issue || '',
                  definition.nodes,
                )}
              />
              <dl className="etl-node-tooltip-list">
                {hoveredDetails.map((item) => (
                  <div key={item.label} className="etl-node-tooltip-row">
                    <dt>{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </NodeTooltip>
      )}
    </>
  );
}

function NodeStatus({
  node,
  output,
  previewNodeId,
  issue,
}: {
  node: import('./types').EtlNode;
  output: string | null;
  previewNodeId?: string;
  issue?: string | null;
}) {
  return (
    <>
      {(output === node.id ||
        (!!previewNodeId && previewNodeId === node.id)) && (
        <div className="etl-node-badges">
          {output === node.id && (
            <span className="etl-node-badge etl-badge-output">
              Output finale
            </span>
          )}
          {!!previewNodeId && previewNodeId === node.id && (
            <span className="etl-node-badge etl-badge-preview">
              In anteprima
            </span>
          )}
        </div>
      )}
      {issue && (
        <p>
          {node.configured === false
            ? 'Da configurare'
            : `Configurazione non valida: ${issue}`}
        </p>
      )}
    </>
  );
}
