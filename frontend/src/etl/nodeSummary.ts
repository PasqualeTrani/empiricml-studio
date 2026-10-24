import type { Connector, EtlNode, Expression, SourceFile } from './types';

function expressionSummary(value: Expression): string {
  if (!value || typeof value !== 'object') return '…';
  if ('column' in value) return value.column;
  if ('literal' in value) return JSON.stringify(value.literal);
  if (!('args' in value) || !Array.isArray(value.args)) return '…';
  const symbols: Record<string, string> = {
    eq: '=',
    ne: '≠',
    gt: '>',
    ge: '≥',
    lt: '<',
    le: '≤',
    add: '+',
    subtract: '−',
    multiply: '×',
    divide: '/',
    and: 'AND',
    or: 'OR',
  };
  const args = value.args.map(expressionSummary);
  return symbols[value.op]
    ? args.join(` ${symbols[value.op]} `)
    : `${value.op}(${args.join(', ')})`;
}
export function nodeSummary(
  node: EtlNode,
  connectors: Connector[],
  files: SourceFile[],
) {
  const p = node.parameters;
  if (node.operation === 'extract') {
    const connector = connectors.find((item) => item.id === p.connectorId);
    const path = files.find((file) => file.path === p.path)?.name || p.path;
    return [connector?.name, path || p.query]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 120);
  }
  if (node.operation === 'filter' && p.predicate)
    return expressionSummary(p.predicate as Expression).slice(0, 120);
  if (node.operation === 'calculate' && p.expression)
    return `${p.alias || '…'} = ${expressionSummary(p.expression as Expression)}`.slice(
      0,
      120,
    );
  if (node.operation === 'aggregate')
    return (
      (p.aggregations as {
        function: string;
        column: string;
        alias: string;
      }[]) || []
    )
      .map((item) => `${item.alias} = ${item.function}(${item.column})`)
      .join(' · ')
      .slice(0, 120);
  if (node.operation === 'rename')
    return ((p.mapping as { from: string; to: string }[]) || [])
      .map((item) => `${item.from} → ${item.to}`)
      .join(' · ')
      .slice(0, 120);
  return Object.values(p)
    .filter((value) => typeof value === 'string' || Array.isArray(value))
    .map((value) =>
      Array.isArray(value)
        ? value.filter((item) => typeof item === 'string').join(', ')
        : value,
    )
    .filter(Boolean)
    .join(' · ')
    .slice(0, 120);
}
