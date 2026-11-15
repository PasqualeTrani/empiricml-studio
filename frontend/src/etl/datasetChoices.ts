import type { Dataset } from '../types/empiric';

export function datasetChoices(datasets: Dataset[], projectId?: string) {
  return datasets.filter(
    (dataset) =>
      dataset.projectId === projectId &&
      dataset.latestVersion &&
      (dataset.rows > 0 || dataset.hasNonemptyPartitions),
  );
}
export function datasetLabel(dataset: Dataset) {
  return `${dataset.name} · versione ${dataset.id.slice(0, 8)}`;
}
