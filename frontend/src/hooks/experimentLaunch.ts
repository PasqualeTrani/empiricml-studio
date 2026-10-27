import { post } from '../api';
import {
  EditorConfiguration,
  ExecutionOptions,
  Experiment,
  ExperimentComposition,
} from '../types/empiric';
import { toComposition } from './experimentComposition';

export async function startExperiment(
  laboratoryId: string,
  source: ExperimentComposition | EditorConfiguration,
  executionOptions: ExecutionOptions = {
    autoUpdateBest: false,
    earlyStopping: false,
  },
) {
  const config = 'algorithms' in source ? source : toComposition(source);
  if (!config.algorithms.length) throw new Error('Seleziona un algoritmo');
  const result = await post<{ batchId: string; experiments: Experiment[] }>(
    `/laboratories/${laboratoryId}/experiment-batches`,
    {
      executionOptions,
      common: {
        name: config.name || 'Esperimento senza nome',
        description: config.description,
        steps: config.steps,
        features: config.features,
      },
      algorithms: config.algorithms.map((algorithm) => {
        if (algorithm.kind === 'baseline') return algorithm;
        const { search, ...fixed } = algorithm;
        return {
          ...fixed,
          ...(search
            ? {
                search: {
                  parameterGrid: Object.fromEntries(
                    search.parameters.map((p) => [p.name, p.values]),
                  ),
                  searchType: search.searchType,
                  numSamples:
                    search.searchType === 'random'
                      ? search.numSamples
                      : undefined,
                  randomSeed:
                    search.searchType === 'random' ? search.randomSeed : 0,
                  primaryMetric: null,
                },
              }
            : {}),
        };
      }),
      targetTransforms: config.targetTransforms,
    },
  );
  return result.experiments;
}
