import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { EtlDefinition, EtlSchemas } from './types';

export function schemaDefinition(definition: EtlDefinition) {
  return {
    version: definition.version,
    edges: definition.edges,
    output: definition.output,
    nodes: definition.nodes.map(
      ({ id, operation, parameters, configured }) => ({
        id,
        operation,
        parameters,
        configured,
      }),
    ),
  };
}

function fingerprints(definition: EtlDefinition, versions: string) {
  const sources = new Map<string, string | null>(JSON.parse(versions || '[]'));
  const keys: Record<string, string> = {};
  function visit(id: string, visiting = new Set<string>()): string {
    if (keys[id]) return keys[id];
    if (visiting.has(id)) return 'cycle';
    const node = definition.nodes.find((item) => item.id === id);
    if (!node) return 'missing';
    const path = new Set(visiting).add(id);
    return (keys[id] = JSON.stringify([
      node.operation,
      node.parameters,
      node.configured,
      sources.get(String(node.parameters.datasetId)),
      sources.get(String(node.parameters.pipelineId)),
      definition.edges
        .filter((edge) => edge.target === id)
        .map((edge) => [edge.port, visit(edge.source, path)]),
    ]));
  }
  definition.nodes.forEach((node) => visit(node.id));
  return keys;
}

export function useEtlSchemas(
  id: string,
  definition: EtlDefinition,
  versions: string,
) {
  const signature = JSON.stringify(schemaDefinition(definition));
  const keys = fingerprints(definition, versions);
  const [response, setResponse] = useState<{
    keys: Record<string, string>;
    data: EtlSchemas;
  }>();
  const [failure, setFailure] = useState<{
    signature: string;
    versions: string;
    message: string;
  }>();
  const current = useRef({ signature, versions });
  current.current = { signature, versions };
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void requestSchemas(id, signature, controller.signal)
        .then((data) => {
          if (
            !controller.signal.aborted &&
            current.current.signature === signature &&
            current.current.versions === versions
          ) {
            setResponse({ keys, data });
            setFailure(undefined);
          }
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setFailure({ signature, versions, message: String(error) });
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // The serialized graph excludes labels and canvas geometry.
  }, [id, signature, versions]);
  const nodes = Object.fromEntries(
    Object.entries(response?.data.nodes || {}).filter(
      ([nodeId]) => keys[nodeId] === response?.keys[nodeId],
    ),
  );
  return {
    nodes,
    error:
      failure?.signature === signature && failure.versions === versions
        ? failure.message
        : '',
  };
}

async function requestSchemas(id: string, body: string, signal: AbortSignal) {
  return api<EtlSchemas>(`/etls/${id}/schemas`, {
    method: 'POST',
    body,
    signal,
  });
}
