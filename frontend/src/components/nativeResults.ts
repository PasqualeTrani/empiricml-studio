import { Column, NativeTable, NativeValue } from '../types/empiric';
import { formatTimestamp } from './formatTimestamp';

const labels: Record<string, string> = {
  experiment_id: 'ID',
  name: 'Nome esperimento',
  description: 'Descrizione',
  cv_mean_score: 'Score CV',
  test_score: 'Score Test',
  cv_overfitting_pct: 'CV Overfitting (%)',
  train_mean_score: 'Score training',
  mean_overfitting_pct: 'Overfitting (%)',
  cv_std_score: 'Deviazione standard',
  mean_train_time_s: 'Tempo medio training (s)',
  mean_inference_time_s: 'Tempo medio inferenza (s)',
  is_completed: 'Valutazione completata',
  timestamp_utc: 'Data e ora',
  fold_number: 'Fold',
  validation_score: 'Score validazione',
  train_score: 'Score training',
  overfitting_pct: 'Overfitting (%)',
};
export function columnLabel(name: string) {
  return labels[name.replace(/_\d+$/, '')] || name;
}
export function metricGroup(name: string, metrics: string[]) {
  const match = name.match(/_(\d+)$/);
  if (match) return metrics[Number(match[1]) - 1];
  return /^(cv_|train_|test_score|mean_overfitting|validation_score|overfitting_pct)/.test(
    name,
  )
    ? metrics[0]
    : '';
}
export function numeric(column: Column) {
  return /^(Float|Int|UInt|Decimal)/.test(column.type);
}
export function formatValue(value: NativeValue, column: Column) {
  if (value === null || value === undefined)
    return /^(test_score|cv_overfitting_pct)/.test(column.name) ? '' : '—';
  if (typeof value === 'boolean') return value ? 'Sì' : 'No';
  if (typeof value === 'number') {
    return Number.isInteger(value) && !column.type.startsWith('Float')
      ? String(value)
      : value.toLocaleString('it-IT', { maximumFractionDigits: 6 });
  }
  if (column.name === 'timestamp_utc') return formatTimestamp(value);
  return value;
}
export function sortedRows(
  table: NativeTable,
  field: string,
  ascending: boolean,
) {
  return [...table.rows].sort((a, b) => {
    const x = a[field],
      y = b[field];
    if (x == null) return y == null ? 0 : 1;
    if (y == null) return -1;
    const comparison =
      typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y));
    return ascending ? comparison : -comparison;
  });
}

export function bestScores(
  table: NativeTable,
  metrics: string[],
  minimize: boolean[],
): Record<string, number | null> {
  const best: Record<string, number | null> = {};
  metrics.forEach((_, i) => {
    const name =
      metrics.length > 1 ? `cv_mean_score_${i + 1}` : 'cv_mean_score';
    if (!table.columns.some((column) => column.name === name)) return;
    best[name] = bestColumnScore(table.rows, name, minimize[i]);
  });
  return best;
}

function bestColumnScore(
  rows: NativeTable['rows'],
  name: string,
  minimize: boolean,
) {
  let bestValue: number | null = null;
  for (const row of rows) {
    const value = row[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    if (
      bestValue === null ||
      (minimize ? value < bestValue : value > bestValue)
    )
      bestValue = value;
  }
  return bestValue;
}
