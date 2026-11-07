import { customParameters } from './customFunction';
import { useState } from 'react';
import { formatEtlError, nextNodeLabel } from './etlGraphHelpers';
import { isMerge, proposedEdges } from './guidedDataflows';
import type {
  EtlDefinition,
  EtlEdge,
  EtlNode,
  EtlOperation,
  EtlSchemas,
} from './types';

type Proposal = { node: EtlNode; edges: EtlEdge[] };
type Insertion = { editing?: Proposal; choosing?: EtlNode; notice?: string };

function proposeInsertion(
  entry: EtlOperation,
  definition: EtlDefinition,
  flows: { id: string; name: string }[],
): Insertion {
  const operation = entry.operation;
  if (operation !== 'extract' && !flows.length)
    return { notice: 'Aggiungi prima un dataset tramite Estrai' };
  const node: EtlNode = {
    id: crypto.randomUUID(),
    operation,
    configured: false,
    label: nextNodeLabel(definition.nodes, entry),
    parameters: Object.fromEntries(
      entry.fields.map((field) => [field.name, structuredClone(field.default)]),
    ),
    position: { x: 0, y: 0 },
  };
  if (isMerge(node) && flows.length < 2)
    return {
      notice:
        'Aggiungi almeno due dataflow distinti tramite Estrai prima di unirli.',
    };
  if (
    operation === 'custom_function' ||
    (operation !== 'extract' && (isMerge(node) || flows.length > 1))
  )
    return { choosing: node };
  return {
    editing: {
      node,
      edges: proposedEdges(node, operation === 'extract' ? [] : [flows[0].id]),
    },
  };
}

export function useNodeInsertion(
  definition: EtlDefinition,
  catalog: EtlOperation[],
  flows: { id: string; name: string }[],
) {
  const [insertion, setInsertion] = useState<Insertion>({});
  const close = () => setInsertion({});
  function add(operation: string) {
    const entry = catalog.find((item) => item.operation === operation);
    if (entry) setInsertion(proposeInsertion(entry, definition, flows));
  }
  function edit(id: string) {
    const node = definition.nodes.find((item) => item.id === id);
    if (node) setInsertion({ editing: { node, edges: [] } });
  }
  function choose(ids: string[]) {
    const node = insertion.choosing;
    if (node) {
      const edges = proposedEdges(node, ids);
      const configured =
        node.operation === 'custom_function'
          ? { ...node, parameters: customParameters(edges, flows) }
          : node;
      setInsertion({ editing: { node: configured, edges } });
    }
  }
  return { ...insertion, close, add, edit, choose };
}

export function confirmNode(
  definition: EtlDefinition,
  node: EtlNode,
  edges: EtlEdge[],
): EtlDefinition {
  const exists = definition.nodes.some((item) => item.id === node.id);
  return {
    ...definition,
    nodes: exists
      ? definition.nodes.map((item) => (item.id === node.id ? node : item))
      : [...definition.nodes, node],
    edges: exists ? definition.edges : [...definition.edges, ...edges],
  };
}

export function proposalSchema(
  definition: EtlDefinition,
  proposal: Proposal,
  schemas: EtlSchemas['nodes'],
) {
  const { node, edges } = proposal;
  const inputs = definition.nodes.some((item) => item.id === node.id)
    ? definition.edges.filter((edge) => edge.target === node.id)
    : edges;
  return {
    inputs: inputs.map((edge) => ({
      source: edge.source,
      port: edge.port,
      columns: schemas[edge.source]?.output || null,
    })),
    output: schemas[node.id]?.output || null,
    issue:
      formatEtlError(schemas[node.id]?.issue || '', definition.nodes) || null,
  };
}
