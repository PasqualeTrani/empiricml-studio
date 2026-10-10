import { useState } from 'react';
import { Catalog, Configuration } from '../types/empiric';
import { NumberField } from './NumberField';
import { ParameterEditor } from './EditorControls';
export function ModelParameters({
  catalog,
  config,
  change,
  varyingParameter,
}: {
  catalog: Catalog | null;
  varyingParameter?: string;
  config: Configuration;
  change: (values: Partial<Configuration>) => void;
}) {
  const [search, setSearch] = useState('');
  const parameters = catalog?.models[config.modelAlgorithm] || [];
  const render = (p: (typeof parameters)[number]) =>
    p.editable === false ? (
      <label key={p.name}>
        {p.name}
        <input
          aria-label={p.name}
          disabled
          value={p.reason || 'Controlled by the application'}
        />
        <small>{p.reason}</small>
      </label>
    ) : (
      <fieldset key={p.name} disabled={p.name === varyingParameter}>
        <ParameterEditor
          parameter={p}
          value={config.hyperparameters[p.name]}
          onChange={(value) => {
            const hyperparameters = { ...config.hyperparameters };
            if (value === undefined) delete hyperparameters[p.name];
            else hyperparameters[p.name] = value;
            change({ hyperparameters });
          }}
        />
      </fieldset>
    );
  return (
    <fieldset>
      <legend>Parametri del modello</legend>
      <div className="parameter-grid">
        {parameters.filter((p) => !p.advanced).map(render)}
      </div>
      <details>
        <summary>Parametri avanzati</summary>
        <label>
          Cerca parametri
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className="parameter-grid">
          {parameters
            .filter((p) => p.advanced && p.name.includes(search))
            .map(render)}
        </div>
      </details>
    </fieldset>
  );
}

export function EarlyStoppingSettings({
  enabled,
  config,
  change,
}: {
  config: Configuration;
  change: (values: Partial<Configuration>) => void;
  enabled: boolean;
}) {
  return (
    <>
      <NumberField
        id="classification-threshold"
        label="Soglia di classificazione (problemi binari)"
        min="0.001"
        max="0.999"
        step="any"
        value={config.classificationThreshold}
        onChange={(classificationThreshold) =>
          change({ classificationThreshold })
        }
      />
      {enabled && (
        <label>
          <input
            type="checkbox"
            checked={config.earlyStopping}
            onChange={(e) => change({ earlyStopping: e.target.checked })}
          />
          Early stopping (partizione interna al training; fold esterno riservato
          alla valutazione)
        </label>
      )}
      {enabled && config.earlyStopping && (
        <>
          <NumberField
            id="validation-fraction"
            label="Frazione di validazione"
            min="0.01"
            max="0.49"
            step="any"
            value={config.validationFraction}
            onChange={(validationFraction) => change({ validationFraction })}
          />
          <NumberField
            id="early-stopping-rounds"
            label="Iterazioni di pazienza"
            min={1}
            value={config.earlyStoppingRounds}
            onChange={(earlyStoppingRounds) => change({ earlyStoppingRounds })}
          />
        </>
      )}
    </>
  );
}
