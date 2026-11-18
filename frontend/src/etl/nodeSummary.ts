import type {
  EtlNode,
  EtlOperation,
  Expression,
  ProjectDataset,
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
  if (Array.isArray(value)) return formatDetailList(type, value);
  return formatScalarDetail(value);
}

function formatDetailList(type: string, value: unknown[]) {
  if (type === 'mapping' && Array.isArray(value)) {
    return (
      (value as { from?: string; to?: string }[])
        .map((item) => `${item.from || '…'} → ${item.to || '…'}`)
        .join(', ') || '—'
    );
  }
  if (type === 'aggregations' && Array.isArray(value)) {
    return (
      (value as { alias?: string; function?: string; column?: string }[])
        .map(
          (item) =>
            `${item.alias || '…'} = ${item.function || 'sum'}(${item.column || '…'})`,
        )
        .join(', ') || '—'
    );
  }
  {
    return (
      value
        .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
        .filter(Boolean)
        .join(', ') || '—'
    );
  }
}

function formatScalarDetail(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'Sì' : 'No';
  if (typeof value === 'object') return expressionSummary(value as Expression);
  return String(value ?? '').trim() || '—';
}

export function nodeDetails(
  node: EtlNode,
  operation: EtlOperation | undefined,
  datasets: ProjectDataset[],
  pipelines: import('../pipelines/types').Pipeline[] = [],
): Array<{ label: string; value: string }> {
  const p = node.parameters;
  if (node.operation === 'extract') {
    return [
      {
        label: 'Dataset',
        value:
          datasets.find((d) => d.id === p.datasetId)?.name || 'Non configurato',
      },
    ];
  }
  if (node.operation === 'pipeline') {
    const pipeline = pipelines.find((item) => item.id === p.pipelineId);
    return [
      { label: 'Pipeline', value: pipeline?.name || 'Non disponibile' },
      {
        label: 'Colonna previsione',
        value: String(p.predictionColumn || 'prediction'),
      },
    ];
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

export function nodeSummary(node: EtlNode, datasets: ProjectDataset[]) {
  const p = node.parameters;
  if (node.operation === 'extract') {
    return (
      datasets.find((d) => d.id === p.datasetId)?.name || 'Non configurato'
    );
  }
  if (node.operation === 'filter' && p.predicate)
    return expressionSummary(p.predicate as Expression).slice(0, 120);
  if (node.operation === 'calculate' && p.expression)
    return `${p.alias || '…'} = ${expressionSummary(p.expression as Expression)}`.slice(
      0,
      120,
    );
  return transformSummary(node);
}

function transformSummary(node: EtlNode) {
  const p = node.parameters;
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
  return parameterSummary(p);
}

function parameterSummary(p: Record<string, unknown>) {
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
