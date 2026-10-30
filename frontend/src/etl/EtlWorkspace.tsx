import { useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { EtlCatalog } from './EtlCatalog';
import { EtlDiagram } from './EtlDiagram';
import { NodePanel } from './NodePanel';
import {
  hasRequiredInputs,
  nextNodeLabel,
  resolveOutputNode,
} from './etlGraphHelpers';
import type {
  EtlDefinition,
  EtlNode,
  EtlOperation,
  EtlSchemas,
  ProjectDataset,
} from './types';

export function createEtlNode(
  entry: EtlOperation,
  nodes: EtlNode[],
  position?: { x: number; y: number },
): EtlNode {
  return {
    configured: false,
    id: crypto.randomUUID(),
    operation: entry.operation,
    label: nextNodeLabel(nodes, entry),
    parameters: Object.fromEntries(
      entry.fields.map((field) => [field.name, structuredClone(field.default)]),
    ),
    position: position
      ? { x: Math.round(position.x), y: Math.round(position.y) }
      : { x: (nodes.length % 4) * 260, y: Math.floor(nodes.length / 4) * 160 },
  };
}

export function EtlWorkspace({
  definition,
  onChange,
  catalog,
  datasets,
  schemas,
  selected,
  onSelect,
  previewNodeId,
  children,
}: {
  definition: EtlDefinition;
  onChange: (definition: EtlDefinition) => void;
  catalog: EtlOperation[];
  datasets: ProjectDataset[];
  schemas: EtlSchemas['nodes'];
  selected: string;
  onSelect: (id: string) => void;
  previewNodeId?: string;
  children?: React.ReactNode;
}) {
  const [editing, setEditing] = useState<EtlNode | null>(null);
  function change(next: EtlDefinition) {
    onChange(next);
    if (!next.nodes.some((node) => node.id === selected))
      onSelect(next.output || '');
  }
  function confirm(node: EtlNode) {
    const nodes = definition.nodes.some((item) => item.id === node.id)
      ? definition.nodes.map((item) => (item.id === node.id ? node : item))
      : [...definition.nodes, node];
    onChange({
      ...definition,
      nodes,
      output: resolveOutputNode(nodes, definition.edges, definition.output),
    });
    onSelect(node.id);
    setEditing(null);
  }
  function add(operation: string, position?: { x: number; y: number }) {
    const entry = catalog.find((item) => item.operation === operation);
    if (entry) confirm(createEtlNode(entry, definition.nodes, position));
  }
  return (
    <ReactFlowProvider>
      <div className="etl-workspace">
        <section className="etl-canvas-section">
          {children}
          <EtlCatalog catalog={catalog} onAdd={add} />
          <EtlDiagram
            definition={definition}
            catalog={catalog}
            datasets={datasets}
            schemas={schemas}
            selected={selected}
            onSelect={onSelect}
            previewNodeId={previewNodeId}
            onAddOperation={add}
            onChange={change}
            onEditNode={(id) =>
              setEditing(
                definition.nodes.find((node) => node.id === id) || null,
              )
            }
          />
        </section>
      </div>
      {editing && (
        <NodePanel
          key={editing.id}
          node={editing}
          catalog={catalog}
          datasets={datasets}
          connected={hasRequiredInputs(editing, definition.edges)}
          schema={schemas[editing.id]}
          onClose={() => setEditing(null)}
          onConfirm={confirm}
        />
      )}
    </ReactFlowProvider>
  );
}
