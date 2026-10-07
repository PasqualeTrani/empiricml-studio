export type ValidationMethodType =
  | 'StratifiedKFold'
  | 'KFold'
  | 'GroupKFold'
  | 'RepeatedKFold'
  | 'TimeSeriesSplit';

export type ComparisonMode = 'statistical' | 'threshold';

export interface Experiment {
  id: string;
  labId: string;
  name: string;
  description: string;
  score: number;
  stdScore: number;
  overfittingPercent: number; // e.g. 1.8 (+1.8%)
  avgTrainingTime: string; // e.g. "8.4s"
  avgInferenceTime: string; // e.g. "2.1ms"
  status: 'completed' | 'running';
  timestamp: string; // e.g. "2026-03-25 14:30"
  modelAlgorithm?: string;
  preprocessing?: string[]; // Selected EmpiricML transformers
  hyperparameters?: Record<string, string | number | boolean>;
}

export interface Laboratory {
  id: string;
  projectId: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;

  // 1. DATASET
  datasetName: string;
  targetVariable: string;
  datasetRows?: number;
  datasetFeatures?: number;

  // 2. Metodo di Validazione
  validationMethod: ValidationMethodType;
  cvFolds: number;
  randomSeed?: number;

  // 3. Metriche (senza distinzione primaria/secondaria)
  metrics: string[];

  // 4. Comparazione (Statistica oppure Threshold Percentuale)
  comparisonMode: ComparisonMode;
  comparisonDetail: string; // es. "Wilcoxon Signed-Rank (α=0.05)" oppure "Soglia Minima ≥ 1.5%"
  thresholdPercent?: number;

  // Esperimenti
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
