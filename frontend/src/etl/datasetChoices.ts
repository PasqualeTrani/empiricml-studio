import type { Dataset } from '../types/empiric';

export function datasetChoices(datasets: Dataset[], projectId?: string) {
  return datasets.filter(
    (dataset) =>
      !dataset.provenance ||
      (dataset.projectId === projectId &&
        dataset.latestEtlResult &&
        dataset.rows > 0),
  );
}
export function datasetLabel(dataset: Dataset) {
  return dataset.provenance
    ? `ETL · ${dataset.name} · versione ${dataset.provenance.runId.slice(0, 8)}`
    : dataset.name;
}
