import { expect, it } from 'vitest';
import {
  compositionCounts,
  toComposition,
  copyExperimentConfiguration,
} from './experimentComposition';
import { emptyConfiguration } from './usePipelineEditor';
import { ManualAlgorithm } from '../types/empiric';

const fixed: ManualAlgorithm = {
  id: 'fixed',
  kind: 'manual',
  modelAlgorithm: 'MLP',
  hyperparameters: {
    hidden_layer_sizes: [64, 32],
    shuffle: false,
    alpha: 0,
    activation: '',
    random_state: null,
  },
};
const grid: ManualAlgorithm = {
  ...fixed,
  id: 'grid',
  hyperparameters: {},
  search: {
    parameters: [
      { name: 'hidden_layer_sizes', values: [[64], [64, 32]] },
      { name: 'alpha', values: [0, 0.1, 0.2] },
    ],
    searchType: 'grid',
    randomSeed: 0,
    primaryMetric: 'RMSE',
  },
};
it('counts the acceptance product and implicit versus explicit original target', () => {
  const config = {
    ...toComposition(emptyConfiguration()),
    algorithms: [fixed, grid, { id: 'baseline', kind: 'baseline' as const }],
    targetTransforms: [null, 'Log1pTarget'],
  };
  expect(compositionCounts(config, 10)).toEqual({
    total: 34,
    valid: true,
    error: '',
  });
  expect(compositionCounts({ ...config, targetTransforms: [] }, 10).total).toBe(
    17,
  );
  expect(
    compositionCounts({ ...config, targetTransforms: ['Log1pTarget'] }, 10)
      .total,
  ).toBe(17);
});
it('preserves historical fixed values and baseline recipes without training controls', () => {
  const old = {
    ...emptyConfiguration(),
    modelAlgorithm: fixed.modelAlgorithm,
    hyperparameters: fixed.hyperparameters,
    earlyStopping: true,
    classificationThreshold: 0.7,
    targetTransform: 'Log1pTarget',
  };
  const config = toComposition(old);
  expect(config.algorithms[0]).toMatchObject(
    fixed.kind === 'manual' ? { hyperparameters: fixed.hyperparameters } : {},
  );
  expect(config.earlyStopping).toBe(false);
  expect(toComposition(old, 'binary').targetTransforms).toEqual([]);
  expect(
    toComposition({ ...old, baselinePresetId: 'mlp_base' }).algorithms[0],
  ).toMatchObject({ baselinePresetId: 'mlp_base' });
});
it('checks actual launch limits without silently reducing random trials', () => {
  const random = {
    ...grid,
    search: {
      ...grid.search!,
      parameters: [
        { name: 'alpha', values: Array.from({ length: 100 }, (_, i) => i) },
      ],
      searchType: 'random' as const,
      numSamples: 64,
    },
  };
  const config = {
    ...toComposition(emptyConfiguration()),
    algorithms: [random],
    targetTransforms: [null, 'Log1pTarget', 'SquareTarget', 'CubeTarget'],
  };
  expect(compositionCounts(config, 10).total).toBe(256);
  expect(
    compositionCounts({ ...config, algorithms: [random, fixed] }, 10).valid,
  ).toBe(false);
  for (const values of [[], [1, 1], [undefined]]) {
    const invalid = {
      ...grid,
      search: { ...grid.search!, parameters: [{ name: 'alpha', values }] },
    };
    expect(
      compositionCounts({ ...config, algorithms: [invalid] }, 10).valid,
    ).toBe(false);
  }
});

it('copies resolved trials as one independent configuration with typed values and ordered steps', () => {
  const source = {
    ...emptyConfiguration(),
    name: 'Trial',
    description: 'Original description',
    modelAlgorithm: fixed.modelAlgorithm,
    hyperparameters: structuredClone(fixed.hyperparameters),
    features: ['second', 'first'],
    steps: ['first', 'second'].map((id) => ({
      id,
      transformer: 'StandardScaler',
      parameters: { features: ['x'], nested: { values: [null, false, 0, ''] } },
    })),
    earlyStopping: true,
    classificationThreshold: 0.8,
    targetTransform: 'Log1pTarget',
    editor: {
      mode: 'hpo' as const,
      hpo: grid.search,
      parameter: '',
      values: [],
    },
  };
  const saved = structuredClone(source);
  const copy = copyExperimentConfiguration(source);
  expect(copy.name).toBe('Trial · Copia');
  expect(copy.description).toBe(source.description);
  expect(copy.steps).toEqual(source.steps);
  expect(copy.features).toEqual(source.features);
  const composition = toComposition(copy);
  expect(composition.algorithms).toHaveLength(1);
  expect(composition.algorithms[0]).toMatchObject({
    hyperparameters: fixed.hyperparameters,
  });
  expect(composition.algorithms[0]).not.toHaveProperty('search');
  expect(composition.targetTransforms).toEqual(['Log1pTarget']);
  expect(composition.earlyStopping).toBe(false);
  (copy.hyperparameters.hidden_layer_sizes as number[]).push(16);
  (copy.steps[0].parameters.nested as { values: unknown[] }).values.push(1);
  copy.features.reverse();
  const algorithm = composition.algorithms[0] as ManualAlgorithm;
  (algorithm.hyperparameters.hidden_layer_sizes as number[]).push(8);
  expect(source).toEqual(saved);
  expect(copy.hyperparameters.hidden_layer_sizes).toEqual([64, 32, 16]);
});

it('copies a baseline recipe without recreating the baseline battery', () => {
  const copy = copyExperimentConfiguration({
    ...emptyConfiguration(),
    modelAlgorithm: 'LinearRegression',
    baselinePreset: {
      id: 'linear_regression_base',
      modelAlgorithm: 'LinearRegression',
      version: '0.2.3',
      preprocessing: [{ name: 'StandardScaler', parameters: {} }],
    },
  });
  const config = toComposition(copy);
  expect(config.algorithms).toHaveLength(1);
  expect(config.algorithms[0]).toMatchObject({
    kind: 'manual',
    baselinePresetId: 'linear_regression_base',
  });
  expect(compositionCounts(config, 10).total).toBe(1);
});

it.each(['a'.repeat(200), '🌱'.repeat(200)])(
  'limits copied names to 200 characters without splitting Unicode: %s',
  (name) => {
    const copy = copyExperimentConfiguration({
      ...emptyConfiguration(),
      modelAlgorithm: 'KNN',
      name,
    });
    expect(Array.from(copy.name)).toHaveLength(200);
    expect(copy.name.endsWith(' · Copia')).toBe(true);
    expect(copy.name).toBe(
      Array.from(name).slice(0, 192).join('') + ' · Copia',
    );
  },
);
