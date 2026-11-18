import type { Configuration, Experiment, Laboratory } from '../types/empiric';
import type { DatasetSettings } from '../etl/DatasetSettings';

export interface Pipeline {
  inference?: {
    runId: string;
    problem: 'regression' | 'binary';
    positiveClass: unknown;
  } | null;
  id: string;
  projectId: string;
  name: string;
  description: string;
  projectDatasetId: string;
  datasetName: string;
  targetVariable: string;
  problem: 'regression' | 'binary';
  configuration: Configuration;
  revision: number;
  cron: string | null;
  granularity: DatasetSettings['granularity'];
  latestSuccessfulRunId: string | null;
  operation: PipelineRun | null;
}
export interface PipelineRun {
  id: string;
  revision: number;
  configuration: Configuration;
  snapshotId: string | null;
  producerJobId: string | null;
  trigger: string;
  status: string;
  error: string | null;
  createdAt: string;
  finishedAt?: string;
  result: { artifact: string; trainingRows: number } | null;
}
export interface PipelineSource {
  experiment: Experiment;
  laboratory: Laboratory;
}
export const activeRun = (status?: string) =>
  !!status && ['waiting', 'queued', 'running'].includes(status);
