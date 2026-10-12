import { Column, Configuration, Dataset, Preview } from '../types/empiric';

export interface PreviewSnapshot {
  complete: boolean;
  key: string;
  labId: string;
  result: Preview;
}

export function matchingPrefix(previous: string, next: string) {
  const old = JSON.parse(previous),
    current = JSON.parse(next);
  if (
    old.earlyStopping !== current.earlyStopping ||
    old.validationFraction !== current.validationFraction
  )
    return 0;
  let count = 0;
  while (
    count < old.steps.length &&
    count < current.steps.length &&
    JSON.stringify(old.steps[count]) === JSON.stringify(current.steps[count])
  )
    count++;
  return count;
}

export function visiblePreview(
  snapshot: PreviewSnapshot | null,
  request: { key: string; labId: string; features: string[] },
) {
  if (!snapshot || snapshot.labId !== request.labId) return null;
  const current = snapshot.key === request.key;
  const steps = snapshot.result.steps.slice(
    0,
    matchingPrefix(snapshot.key, request.key),
  );
  const columns =
    steps.at(-1)?.columns || (current ? snapshot.result.columns : []);
  return {
    ...snapshot.result,
    steps,
    columns,
    blockedStep: current ? snapshot.result.blockedStep : null,
    invalidFeatures: request.features.filter(
      (name) => !columns.some((column) => column.name === name),
    ),
  };
}

export function schemaAccessors(
  dataset: Dataset | null,
  preview: Preview | null,
  target: string,
  status: string,
) {
  const columns = (index: number): Column[] =>
    (index === 0 ? dataset?.columns : preview?.steps[index - 1]?.columns) || [];
  const available = (index: number) =>
    columns(index)
      .map((column) => column.name)
      .filter((name) => name !== target && name !== '__studio_row_id__');
  const generated = (index: number) =>
    available(index).filter(
      (name) => !dataset?.columns.some((column) => column.name === name),
    );
  const schemaStatus = (index: number) => {
    if (!dataset) return 'Caricamento dataset…';
    return index === 0 || preview?.steps[index - 1] ? undefined : status;
  };
  return { available, generated, schemaStatus };
}

export const previewConfiguration: Configuration = {
  name: 'Preview',
  description: '',
  modelAlgorithm: 'XGBoost',
  steps: [],
  features: [],
  hyperparameters: {},
  earlyStopping: false,
  earlyStoppingRounds: 20,
  validationFraction: 0.2,
  classificationThreshold: 0.5,
};

export function retainSnapshot(
  snapshot: PreviewSnapshot | null,
  request: { key: string; labId: string },
) {
  const result = visiblePreview(snapshot, { ...request, features: [] });
  return snapshot && result ? { ...snapshot, result, complete: false } : null;
}

export function isPreviewReady(
  snapshot: PreviewSnapshot | null,
  key: string,
  labId: string,
) {
  return (
    !!snapshot?.complete &&
    snapshot.key === key &&
    snapshot.labId === labId &&
    !snapshot.result.blockedStep
  );
}
