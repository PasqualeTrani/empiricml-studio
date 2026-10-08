export type ValidationMethodType =
  | 'StratifiedKFold'
  | 'KFold'
  | 'GroupKFold'
  | 'RepeatedKFold'
  | 'TimeSeriesSplit';
export type ComparisonMode = 'statistical' | 'threshold';
export interface Column {
  name: string;
  type: string;
}
export interface Dataset {
  id: string;
  name: string;
  rows: number;
  columns: Column[];
  preview: Record<string, unknown>[];
  separator?: string;
}
export interface Parameter {
  name: string;
  type: string;
  required: boolean;
  default: unknown;
  description: string;
  advanced?: boolean;
}
export interface Transformer {
  name: string;
  description: string;
  parameters: Parameter[];
}
export interface Catalog {
  transformers: Transformer[];
  models: Record<string, Parameter[]>;
  metrics: { name: string; minimize: boolean; problem: string }[];
}
export interface PipelineStep {
  id: string;
  transformer: string;
  parameters: Record<string, unknown>;
}
export interface Configuration {
  name: string;
  description: string;
  modelAlgorithm: string;
  steps: PipelineStep[];
  features: string[];
  hyperparameters: Record<string, unknown>;
  earlyStopping: boolean;
  earlyStoppingRounds: number;
  validationFraction: number;
  classificationThreshold: number;
}
export interface Preview {
  steps: {
    stepId: string;
    columns: Column[];
    created: string[];
    replaced: string[];
    removed: string[];
  }[];
  columns: Column[];
  invalidFeatures: string[];
}
export interface Result {
  folds: {
    fold: number;
    metrics: Record<string, number>;
    trainMetrics: Record<string, number>;
    trainingSeconds: number;
    inferenceSeconds: number;
    effectiveParameters: Record<string, unknown>;
  }[];
  summary: Record<string, { mean: number; std: number }>;
  versions: Record<string, string>;
}
export interface Experiment {
  id: string;
  labId: string;
  name: string;
  description: string;
  modelAlgorithm: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'interrupted';
  configuration: Configuration;
  error: string | null;
  result: Result | null;
  createdAt: string;
}
export interface Laboratory {
  id: string;
  projectId: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  datasetId: string;
  datasetName: string;
  targetVariable: string;
  problem: 'binary' | 'regression';
  datasetRows?: number;
  datasetFeatures?: number;
  validationMethod: ValidationMethodType;
  cvFolds: number;
  randomSeed?: number;
  metrics: string[];
  comparisonMode: ComparisonMode;
  comparisonDetail: string;
  thresholdPercent?: number;
  experiments: Experiment[];
}
export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  laboratories: Laboratory[];
}
