import type { Filter, Formula, Scalar, Source } from './types';
export function filterColumns(source: Source | undefined, formulas: Formula[]) {
  if (!source) return [];
  return [
    ...source.columns,
    ...formulas
      .filter((f) => f.datasetId === source.id && f.kind === 'row')
      .map((f) => ({ name: f.name, type: 'Float64' })),
  ];
}
function convert(value: string, dtype: string): Scalar {
  if (/Int|Float|Decimal/.test(dtype)) {
    const number = Number(value);
    if (!Number.isFinite(number))
      throw new Error('Inserisci un numero valido.');
    return number;
  }
  if (dtype === 'Boolean') {
    if (!['true', 'false'].includes(value))
      throw new Error('Usa true oppure false.');
    return value === 'true';
  }
  return value;
}
export function filterValues(
  input: string,
  dtype: string,
  op: Filter['op'],
): Scalar[] {
  if (['missing', 'present'].includes(op)) return [];
  if (op === 'contains') return [input];
  const parts = input.split(';');
  if (op === 'range' && parts.length !== 2)
    throw new Error('Inserisci minimo;massimo.');
  return parts.map((value) =>
    op === 'range' && value === '' ? null : convert(value, dtype),
  );
}
