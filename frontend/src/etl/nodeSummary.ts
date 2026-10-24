import type {
  Connector,
  EtlNode,
  EtlOperation,
  Expression,
  SourceFile,
} from './types';

function expressionSummary(value: Expression): string {
  if (!value || typeof value !== 'object') return '…';
  if ('column' in value) return value.column || '…';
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

function formatDetailValue(type: string, value: unknown): string {
  if (type === 'expression') return expressionSummary(value as Expression);
  if (type === 'boolean') return value ? 'Sì' : 'No';
  if (type === 'mapping' && Array.isArray(value)) {
    return (
      value
        .map((item: { from?: string; to?: string }) => `${item.from || '…'} → ${item.to || '…'}`)
        .join(', ') || '—'
    );
  }
  if (type === 'aggregations' && Array.isArray(value)) {
    return (
      value
        .map(
          (item: { alias?: string; function?: string; column?: string }) =>
            `${item.alias || '…'} = ${item.function || 'sum'}(${item.column || '…'})`,
        )
        .join(', ') || '—'
    );
  }
  if (Array.isArray(value)) {
    return (
      value
        .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
        .filter(Boolean)
        .join(', ') || '—'
    );
  }
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'Sì' : 'No';
  if (typeof value === 'object') return expressionSummary(value as Expression);
  return String(value ?? '').trim() || '—';
}

export function nodeDetails(
  node: EtlNode,
  operation: EtlOperation | undefined,
  connectors: Connector[],
  files: SourceFile[],
): Array<{ label: string; value: string }> {
  const p = node.parameters;
  if (node.operation === 'extract') {
    const connector = connectors.find((item) => item.id === p.connectorId);
    const fileName =
      files.find((file) => file.path === p.path)?.name || String(p.path || '');
    const details: Array<{ label: string; value: string }> = [
      {
        label: 'Connettore',
        value: connector
          ? `${connector.name} · ${connector.kind}`
          : 'Non configurato',
      },
    ];
    if (connector && ['local', 's3'].includes(connector.kind)) {
      details.push({
        label: 'File da leggere',
        value: fileName || 'Non selezionato',
      });
      details.push({
        label: 'Formato',
        value: String(p.format || 'csv').toUpperCase(),
      });
    } else if (connector || p.query) {
      details.push({
        label: 'Query SQL',
        value: String(p.query || 'Non definita'),
      });
    } else if (fileName) {
      details.push({ label: 'File da leggere', value: fileName });
    }
    return details;
  }
  if (operation?.fields.length) {
    return operation.fields.map((field) => ({
      label: field.label,
      value: formatDetailValue(
        field.type,
        Object.hasOwn(p, field.name) ? p[field.name] : field.default,
      ),
    }));
  }
  return Object.entries(p).map(([key, value]) => ({
    label: key,
    value: formatDetailValue('text', value),
  }));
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
