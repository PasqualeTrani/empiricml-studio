import { Page } from '@playwright/test';
import {
  Configuration,
  Experiment,
  Laboratory,
  Project,
} from '../../src/types/empiric';

const timestamp = '2026-10-15T18:08:00Z';
const names = [
  'home_rate_loss_overall',
  'home_rate_win_overall',
  'away_rate_win_overall',
  'away_rate_loss_overall',
  'home_rate_draw_overall',
  'away_rate_draw_overall',
  'historical_rate_of_2',
  'historical_rate_of_1',
  'historical_rate_of_x',
];
const configuration: Configuration = {
  name: '',
  description: '',
  modelAlgorithm: 'CatBoost',
  features: names,
  steps: [
    {
      id: 'log',
      transformer: 'Log1pFeatures',
      parameters: { features: names },
    },
  ],
  hyperparameters: {},
  earlyStopping: false,
  earlyStoppingRounds: 20,
  validationFraction: 0.2,
  classificationThreshold: 0.5,
  baselinePreset: {
    id: 'catboost_base',
    modelAlgorithm: 'CatBoost',
    version: '0.2.3',
    preprocessing: [],
  },
};
const algorithms = [
  'catboost',
  'catboost',
  'lightgbm',
  'hgb',
  'svm',
  'xgboost',
  'random_forest',
  'mlp',
  'linear_regression',
  'knn',
  'decision_tree',
];
export const referenceExperiments: Experiment[] = algorithms.map(
  (algorithm, index) => ({
    id: `experiment-${index}`,
    labId: 'lab',
    nativeExperimentId: index + 1,
    name: `Baseline - 1 - Original - ${algorithm}_base - ${index + 1}${index === 0 ? ' - Copia' : ''}`,
    description: '',
    modelAlgorithm: index < 2 ? 'CatBoost' : algorithm,
    status: 'completed',
    configuration: {
      ...configuration,
      name: `Baseline - 1 - Original - ${algorithm}_base - ${index + 1}${index === 0 ? ' - Copia' : ''}`,
    },
    error: null,
    createdAt: timestamp,
    launch: {
      id: 'launch',
      type: 'batch',
      name: 'Baseline 1',
      position: index + 1,
      total: 11,
    },
    batch: {
      id: 'batch',
      sourceConfigurationId: 'catboost',
      targetTransform: null,
      position: index + 1,
      total: 11,
    },
    result: {
      details: {
        columns: [
          { name: 'fold_number', type: 'Int64' },
          { name: 'validation_score', type: 'Float64' },
          { name: 'train_score', type: 'Float64' },
          { name: 'overfitting_pct', type: 'Float64' },
        ],
        rows: Array.from({ length: 5 }, (_, fold) => ({
          fold_number: fold + 1,
          validation_score: 0.098 + fold / 10000,
          train_score: 0.089,
          overfitting_pct: 9.65,
        })),
      },
      folds: [],
      versions: {},
      classes: null,
    },
  }),
);
export const referenceLab: Laboratory = {
  id: 'lab',
  projectId: 'project',
  name: 'Fotball',
  description: '',
  createdAt: timestamp,
  updatedAt: timestamp,
  datasetId: 'dataset',
  datasetName: 'matches_complete.csv',
  targetVariable: 'prob_1',
  problem: 'regression',
  validationMethod: 'KFold',
  cvFolds: 5,
  metrics: ['RMSE'],
  comparisonMode: 'threshold',
  thresholdPercent: 1,
  comparisonDetail: 'Soglia percentuale',
  experiments: referenceExperiments,
  results: {
    columns: [
      'experiment_id',
      'name',
      'description',
      'cv_mean_score',
      'mean_overfitting_pct',
      'cv_std_score',
    ].map((name) => ({
      name,
      type: name === 'name' || name === 'description' ? 'String' : 'Float64',
    })),
    rows: referenceExperiments.map((experiment, index) => ({
      experiment_id: index + 1,
      name: experiment.name,
      description: '',
      cv_mean_score: 0.097839 + index * 0.0006,
      mean_overfitting_pct: 9.654 + index,
      cv_std_score: 0.000255 + index * 0.0001,
    })),
  },
};
export const referenceProject: Project = {
  id: 'project',
  name: 'Fotball',
  description: '',
  createdAt: timestamp,
  updatedAt: timestamp,
  laboratories: [referenceLab],
};

export async function referenceFixture(page: Page, project = referenceProject) {
  const columns = [...names, 'prob_1'].map((name) => ({
    name,
    type: 'Float64',
  }));
  const importance = {
    id: 'importance',
    experimentId: 'experiment-0',
    status: 'completed',
    metric: 'RMSE',
    nIters: 5,
    createdAt: timestamp,
    analysisMode: 'saved-folds',
    result: {
      features: [
        22.892, 22.324, 20.866, 12.406, 4.448, 2.772, 0.77, 0.716, 0.41,
      ].map((mean, index) => ({
        feature: names[index],
        mean,
        finiteFolds: 5,
        folds: Array.from({ length: 5 }, (_, fold) => mean + fold * 0.01),
      })),
    },
  };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = [];
    if (path.endsWith('/projects')) json = [project];
    else if (path.endsWith('/catalogs'))
      json = {
        models: { CatBoost: [] },
        transformers: [],
        targetTransforms: [],
        baselines: [],
        validationMethods: [],
        metrics: [{ name: 'RMSE', minimize: true, problem: 'regression' }],
      };
    else if (path.includes('/datasets/')) json = { id: 'dataset', columns };
    else if (path.endsWith('/previews')) json = { id: 'preview' };
    else if (path.endsWith('/jobs/preview'))
      json = {
        status: 'completed',
        result: { columns, steps: [], invalidFeatures: [], blockedStep: null },
      };
    else if (path.endsWith('/feature-importances')) json = [importance];
    else if (path.endsWith('/jobs/importance')) json = importance;
    await route.fulfill({ json });
  });
}
