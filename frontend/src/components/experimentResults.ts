import { Column, Experiment, NativeTable } from '../types/empiric';

function metricFields(metrics: string[], index: number) {
  const suffix = metrics.length > 1 ? `_${index + 1}` : '';
  return [
    'cv_mean_score',
    'mean_overfitting_pct',
    'test_score',
    'cv_overfitting_pct',
    'cv_std_score',
  ].map((name) => name + suffix);
}

export function experimentResults(
  table: NativeTable,
  metrics: string[],
  experiments: Experiment[],
  compact: boolean,
): NativeTable {
  const fields = metrics.flatMap((_, index) => metricFields(metrics, index));
  const metricColumns: Column[] = fields
    .filter((name) => !compact || !name.startsWith('cv_std_score'))
    .map((name) => ({ name, type: 'Float64' }));
  const otherColumns = table.columns.filter(
    ({ name }) =>
      !fields.includes(name) && !name.startsWith('train_mean_score'),
  );
  const columns = compact
    ? [{ name: 'name', type: 'String' }, ...metricColumns]
    : [
        ...otherColumns.filter(({ name }) =>
          ['experiment_id', 'name', 'description'].includes(name),
        ),
        ...metricColumns,
        ...otherColumns.filter(
          ({ name }) =>
            !['experiment_id', 'name', 'description'].includes(name),
        ),
      ];
  const evaluations = new Map(
    experiments.map((experiment) => [
      experiment.nativeExperimentId,
      experiment.result?.testEvaluation,
    ]),
  );
  const rows = table.rows.map((row) => {
    const evaluation = evaluations.get(Number(row.experiment_id));
    const values = metrics.flatMap((metric, index) => {
      const score = evaluation?.metrics.find(({ name }) => name === metric);
      const fields = metricFields(metrics, index);
      return [
        [fields[2], score?.testScore ?? null],
        [fields[3], score?.cvOverfittingPercent ?? null],
      ];
    });
    return { ...row, ...Object.fromEntries(values) };
  });
  return { columns, rows };
}
