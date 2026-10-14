import { expect, it } from 'vitest';
import { compositionCounts, toComposition } from './experimentComposition';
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
