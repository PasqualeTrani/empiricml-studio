import { HpoSettings, Laboratory } from '../types/empiric';

export function hpoCounts(settings?: HpoSettings) {
  const parameters = settings?.parameters || [];
  const combinations = parameters.length
    ? parameters.reduce((n, p) => n * p.values.length, 1)
    : 0;
  const trials =
    settings?.searchType === 'random'
      ? (settings.numSamples ?? Math.min(64, combinations))
      : combinations;
  const distinct = parameters.every(
    (p) =>
      p.name &&
      p.values.every((v) => v !== undefined) &&
      new Set(p.values.map(candidateKey)).size === p.values.length,
  );
  const uniqueParameters =
    new Set(parameters.map((p) => p.name)).size === parameters.length;
  const boundedSpace = combinations > 0 && combinations <= 10000;
  const boundedTrials =
    Number.isInteger(trials) &&
    trials > 0 &&
    trials <= Math.min(256, combinations);
  const valid = distinct && uniqueParameters && boundedSpace && boundedTrials;
  return { combinations, trials, valid };
}

export function SearchControls({
  settings,
  laboratory,
  onChange,
}: {
  settings: HpoSettings;
  laboratory: Laboratory;
  onChange: (value: HpoSettings) => void;
}) {
  const counts = hpoCounts(settings);
  return (
    <fieldset className="hpo-settings">
      <legend>Ricerca iperparametri</legend>
      <label>
        Tipo di ricerca
        <select
          value={settings.searchType}
          onChange={(event) =>
            onChange({
              ...settings,
              searchType: event.target.value as HpoSettings['searchType'],
            })
          }
        >
          <option value="grid">Grid Search</option>
          <option value="random">Random Search</option>
        </select>
      </label>
      {settings.searchType === 'random' && (
        <>
          <label>
            Numero di prove
            <input
              type="number"
              required
              min={1}
              max={Math.min(256, counts.combinations)}
              value={settings.numSamples ?? Math.min(64, counts.combinations)}
              onChange={(event) =>
                onChange({
                  ...settings,
                  numSamples: event.target.valueAsNumber,
                })
              }
            />
          </label>
          <label>
            Seed HPO
            <input
              type="number"
              required
              min={0}
              max={4294967295}
              value={settings.randomSeed}
              onChange={(event) =>
                onChange({
                  ...settings,
                  randomSeed: event.target.valueAsNumber,
                })
              }
            />
          </label>
        </>
      )}
      <label>
        Metrica HPO
        <select
          value={settings.primaryMetric}
          onChange={(event) =>
            onChange({ ...settings, primaryMetric: event.target.value })
          }
        >
          {laboratory.metrics.map((metric) => (
            <option key={metric}>{metric}</option>
          ))}
        </select>
      </label>
      <p role="status">
        {counts.combinations} combinazioni · {counts.trials} esperimenti ·{' '}
        {counts.trials * (laboratory.partitionCount ?? laboratory.cvFolds)}{' '}
        valutazioni sui fold.
      </p>
      <p>
        Limiti: 10.000 combinazioni e 256 esperimenti. Ogni parametro richiede
        una lista di valori distinti.
      </p>
    </fieldset>
  );
}

function candidateKey(value: unknown) {
  return JSON.stringify(value, (_key, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(
      Object.keys(item)
        .sort()
        .map((key) => [key, item[key]]),
    );
  });
}
