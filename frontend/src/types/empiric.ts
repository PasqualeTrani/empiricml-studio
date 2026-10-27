export type ValidationMethodType =
  | 'StratifiedKFold'
  | 'KFold'
  | 'GroupKFold'
  | 'LeaveOneGroupOut'
  | 'TrainTestSplit'
  | 'TimeSeriesSplit';
export type ComparisonMode = 'statistical' | 'threshold';
export interface Column {
  name: string;
  type: string;
}
export interface Dataset {
  createdAt?: string;
  latestVersion?: boolean;
  projectId?: string;
  provenance?: { etlId: string; runId: string };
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
  editable?: boolean;
  reason?: string | null;
}
export interface Transformer {
  name: string;
  description: string;
  parameters: Parameter[];
}
export interface BaselinePreset {
  parameters?: Record<string, unknown>;
  id: string;
  modelAlgorithm: string;
  version: string;
  preprocessing: { name: string; parameters: Record<string, unknown> }[];
}
export interface EditorSettings {
  mode: 'single' | 'baseline' | 'multi-run' | 'hpo';
  hpo?: HpoSettings;
  parameter: string;
  values: unknown[];
}
export interface EditorConfiguration
  extends Omit<Configuration, 'modelAlgorithm'> {
  modelAlgorithm: string | null;
  editor?: EditorSettings;
}
export interface Catalog {
  targetTransforms?: { name: string; domain: string }[];
  baselines?: BaselinePreset[];
  validationMethods: {
    name: string;
    parameters: string[];
    problems: string[];
  }[];
  transformers: Transformer[];
  models: Record<string, Parameter[]>;
  modelMetadata?: Record<
    string,
    {
      earlyStopping: boolean;
    }
  >;
  metrics: { name: string; minimize: boolean; problem: string }[];
}
export interface PipelineStep {
  id: string;
  transformer: string;
  parameters: Record<string, unknown>;
}
export interface Configuration {
  targetTransform?: string | null;
  baselinePresetId?: string | null;
  baselinePreset?: BaselinePreset;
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
  blockedStep: { stepId: string; message: string } | null;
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
export type NativeValue = string | number | boolean | null;
export interface NativeTable {
  columns: Column[];
  rows: Record<string, NativeValue>[];
}
export interface TestEvaluation {
  datasetId: string;
  metrics: {
    name: string;
    testScore: number | null;
    cvOverfittingPercent: number | null;
  }[];
}
export interface Result {
  testEvaluation?: TestEvaluation | null;
  details: NativeTable;
  folds: {
    fold: number;
    effectiveParameters: Record<string, unknown>;
    fittedIterations: number | null;
    bestIteration: number | null;
  }[];
  execution?: {
    experimentId: string;
    nativeExperimentId: number;
    bestRevision: number;
    stopped: boolean;
    evaluatedFolds: number;
    totalFolds: number;
    reason: string | null;
  };
  versions: Record<string, string>;
  classes: unknown[] | null;
}
export interface ManualAlgorithm {
  id: string;
  kind: 'manual';
  modelAlgorithm: string;
  hyperparameters: Record<string, unknown>;
  baselinePresetId?: string | null;
  search?: HpoSettings;
}
export type AlgorithmConfiguration =
  | ManualAlgorithm
  | { id: string; kind: 'baseline' };
export interface ExecutionOptions {
  autoUpdateBest: boolean;
  earlyStopping: boolean;
}
export interface ExperimentComposition
  extends Pick<
    Configuration,
    | 'name'
    | 'description'
    | 'steps'
    | 'features'
    | 'earlyStopping'
    | 'validationFraction'
  > {
  algorithms: AlgorithmConfiguration[];
  targetTransforms: (string | null)[];
}
export interface AnalysisFocus {
  kind: 'feature-importances' | 'feature-selections';
  jobId: string;
}
export interface SelectionProgress {
  initial: string[];
  retained: string[];
  removed: string[];
  currentExperimentId: string;
  phase: 'importance' | 'training' | 'completed';
  conclusion?: 'no-removal' | 'all-removed';
  finalExperimentId?: string | null;
  steps: {
    experimentId: string;
    importanceId: string;
    features: string[];
    removed: string[];
    retained: string[];
  }[];
}
export interface Experiment {
  executionOptions?: ExecutionOptions;
  executionReference?: {
    experimentId: string;
    nativeExperimentId: number;
    bestRevision: number;
  };
  selection?: {
    id: string;
    sourceExperimentId: string;
    sourceName: string;
    step: number;
  };
  testDatasetId?: string | null;
  batch?: {
    id: string;
    sourceConfigurationId: string;
    targetTransform: string | null;
    position: number;
    total: number;
  };
  launch?: {
    id: string;
    type: 'baseline' | 'multi-run' | 'hpo' | 'batch';
    primaryMetric?: string | null;
    combination?: Record<string, unknown>;
    name: string;
    position: number;
    total: number;
    parameter?: string;
    value?: unknown;
  };
  id: string;
  labId: string;
  nativeExperimentId: number | null;
  name: string;
  description: string;
  modelAlgorithm: string;
  status:
    | 'queued'
    | 'running'
    | 'completed'
    | 'stopped'
    | 'failed'
    | 'interrupted';
  configuration: Configuration;
  error: string | null;
  result: Result | null;
  createdAt: string;
}
export interface Laboratory {
  bestExperimentId?: string | null;
  bestRevision?: number;
  testDatasetId?: string | null;
  testDatasetName?: string;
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
  partitionCount?: number;
  randomSeed?: number;
  metrics: string[];
  comparisonMode: ComparisonMode;
  comparisonDetail: string;
  thresholdPercent?: number;
  results: NativeTable;
  experiments: Experiment[];
}
export interface Project {
  datasets?: import('../etl/types').ProjectDataset[];
  etls?: { id: string; name: string; latestDatasetId: string | null }[];
  connectors?: { id: string; name: string }[];
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  laboratories: Laboratory[];
}

export interface HpoSettings {
  parameters: { name: string; values: unknown[] }[];
  searchType: 'grid' | 'random';
  numSamples?: number;
  randomSeed: number;
  primaryMetric: string | null;
}
export interface HpoSummary {
  launch: NonNullable<Experiment['launch']>;
  total: number;
  counts: Record<Experiment['status'], number>;
  best: { experimentId: string; name: string; score: number } | null;
  provisional: boolean;
}
export interface ImportanceFeature {
  feature: string;
  mean: number | null;
  finiteFolds: number;
  folds: (number | null)[];
}
export interface ImportanceJob {
  analysisMode?: 'saved-folds';
  id: string;
  labId: string;
  experimentId: string;
  name: string;
  status: Experiment['status'];
  features: string[];
  metric: string;
  nIters: number;
  createdAt: string;
  error: string | null;
  result?: { native: NativeTable; features: ImportanceFeature[] } | null;
}

export interface AnalysisJob {
  analysisMode?: 'saved-folds';
  nIters?: number;
  progress?: SelectionProgress;
  id: string;
  name: string;
  experimentId: string;
  status: Experiment['status'];
  createdAt: string;
  error: string | null;
  metric: string;
  testDatasetName?: string;
  configuration: Configuration;
  versions: Record<string, string>;
  result?: {
    initial?: string[];
    retained?: string[];
    removed?: string[];
    steps?: {
      features: string[];
      removed: string[];
      native?: NativeTable;
      experimentId?: string;
      importanceId?: string;
      retained?: string[];
    }[];
    phase?: SelectionProgress['phase'];
    currentExperimentId?: string;
    finalExperimentId?: string | null;
    conclusion?: SelectionProgress['conclusion'];
    draft?: EditorConfiguration;
    metrics?: {
      name: string;
      cv: number | null;
      train: number | null;
      test: number | null;
    }[];
    native?: Record<string, unknown>;
  } | null;
}
