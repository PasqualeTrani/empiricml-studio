import type { EtlDefinition, EtlNode } from './types';
import { hasRequiredInputs } from './etlGraphHelpers';
import { incomingEdges } from './guidedDataflows';

function validNodeConnections(definition: EtlDefinition, node: EtlNode) {
  const inputs = incomingEdges(definition, node);
  const singleSuccessor =
    definition.edges.filter((edge) => edge.source === node.id).length <= 1;
  const distinctInputs =
    new Set(inputs.map((edge) => edge.source)).size === inputs.length;
  const validPorts =
    node.operation === 'join' || inputs.every((edge) => edge.port === 'input');
  const validCount =
    node.operation === 'extract'
      ? inputs.length === 0
      : hasRequiredInputs(node, inputs);
  const binaryAppend = node.operation !== 'union' || inputs.length === 2;
  return (
    singleSuccessor &&
    distinctInputs &&
    validPorts &&
    validCount &&
    binaryAppend
  );
}

function isAcyclic(definition: EtlDefinition) {
  const visited = new Set<string>();
  const visiting = new Set<string>();
  function visit(node: EtlNode): boolean {
    if (visiting.has(node.id)) return false;
    if (visited.has(node.id)) return true;
    visiting.add(node.id);
    const valid = incomingEdges(definition, node).every((edge) =>
      visit(definition.nodes.find((item) => item.id === edge.source)!),
    );
    visiting.delete(node.id);
    visited.add(node.id);
    return valid;
  }
  return definition.nodes.every(visit);
}

// Compatibility is structural. Incomplete parameters still belong in the editor.
export function supportsGuidedFlows(definition: EtlDefinition): boolean {
  const ids = new Set(definition.nodes.map((node) => node.id));
  const validIds =
    ids.size === definition.nodes.length &&
    definition.edges.every(
      (edge) => ids.has(edge.source) && ids.has(edge.target),
    );
  return (
    validIds &&
    definition.nodes.every((node) => validNodeConnections(definition, node)) &&
    isAcyclic(definition)
  );
}
