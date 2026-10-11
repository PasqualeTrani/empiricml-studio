import { HpoSettings, Laboratory, Parameter } from '../types/empiric';
import { ParameterEditor } from './EditorControls';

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
      new Set(p.values.map((v) => JSON.stringify(v))).size === p.values.length,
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

export function HpoSettingsPanel({
  settings,
  parameters,
  laboratory,
  onChange,
}: {
  settings: HpoSettings;
  parameters: Parameter[];
  laboratory: Laboratory;
  onChange: (value: HpoSettings) => void;
}) {
  const counts = hpoCounts(settings);
  const editable = parameters.filter((p) => p.editable !== false);
  const updateParameter = (
    index: number,
    value: HpoSettings['parameters'][number],
  ) =>
    onChange({
      ...settings,
      parameters: settings.parameters.map((p, i) => (i === index ? value : p)),
    });
  return (
    <fieldset className="hpo-settings">
      <legend>Ricerca iperparametri</legend>
      <p>
        I valori della ricerca sostituiscono i parametri fissi corrispondenti.
      </p>
      {settings.parameters.map((parameter, index) => (
        <div key={index} className="hpo-parameter">
          <label>
            Parametro HPO {index + 1}
            <select
              value={parameter.name}
              required
              onChange={(event) =>
                updateParameter(index, { name: event.target.value, values: [] })
              }
            >
              <option value="">Seleziona parametro</option>
              {editable.map((p) => (
                <option
                  key={p.name}
                  disabled={settings.parameters.some(
                    (other, i) => i !== index && other.name === p.name,
                  )}
                >
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <ParameterEditor
            parameter={{
              name: `Candidati HPO ${index + 1}`,
              type: 'JSON',
              required: true,
              default: null,
              description:
                'Lista JSON, ad esempio [2, 4] oppure [{"0":1,"1":2}, null]',
            }}
            value={parameter.values}
            onChange={(value) =>
              updateParameter(index, {
                ...parameter,
                values: Array.isArray(value) ? value : [],
              })
            }
          />
          <button
            type="button"
            onClick={() =>
              onChange({
                ...settings,
                parameters: settings.parameters.filter((_, i) => i !== index),
              })
            }
          >
            Rimuovi parametro {index + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          onChange({
            ...settings,
            parameters: [...settings.parameters, { name: '', values: [] }],
          })
        }
      >
        Aggiungi parametro HPO
      </button>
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
