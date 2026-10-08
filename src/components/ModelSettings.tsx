import { useState } from 'react';
import { Catalog, Configuration } from '../types/empiric';
import { NumberField } from './NumberField';
import { ParameterEditor } from './EditorControls';
export function ModelParameters({
  catalog,
  config,
  change,
}: {
  catalog: Catalog | null;
  config: Configuration;
  change: (values: Partial<Configuration>) => void;
}) {
  const [search, setSearch] = useState('');
  const parameters = catalog?.models[config.modelAlgorithm] || [];
  const render = (p: (typeof parameters)[number]) => (
    <ParameterEditor
      key={p.name}
      parameter={p}
      value={config.hyperparameters[p.name]}
      onChange={(value) => {
        const hyperparameters = { ...config.hyperparameters };
        if (value === undefined) delete hyperparameters[p.name];
        else hyperparameters[p.name] = value;
        change({ hyperparameters });
      }}
    />
  );
  return (
    <fieldset>
      <legend>Model parameters</legend>
      {parameters.filter((p) => !p.advanced).map(render)}
      <details>
        <summary>Advanced parameters</summary>
        <label>
          Search parameters
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {parameters
          .filter((p) => p.advanced && p.name.includes(search))
          .map(render)}
      </details>
    </fieldset>
  );
}

export function EarlyStoppingSettings({
  config,
  change,
}: {
  config: Configuration;
  change: (values: Partial<Configuration>) => void;
}) {
  return (
    <>
      <NumberField
        id="classification-threshold"
        label="Classification threshold (binary problems)"
        min="0.001"
        max="0.999"
        step="any"
        value={config.classificationThreshold}
        onChange={(classificationThreshold) =>
          change({ classificationThreshold })
        }
      />
      <label>
        <input
          type="checkbox"
          checked={config.earlyStopping}
          onChange={(e) => change({ earlyStopping: e.target.checked })}
        />
        Early stopping (internal training split; outer fold reserved for
        evaluation)
      </label>
      {config.earlyStopping && (
        <>
          <NumberField
            id="validation-fraction"
            label="Validation fraction"
            min="0.01"
            max="0.49"
            step="any"
            value={config.validationFraction}
            onChange={(validationFraction) => change({ validationFraction })}
          />
          <NumberField
            id="early-stopping-rounds"
            label="Patience rounds"
            min={1}
            value={config.earlyStoppingRounds}
            onChange={(earlyStoppingRounds) => change({ earlyStoppingRounds })}
          />
        </>
      )}
    </>
  );
}
