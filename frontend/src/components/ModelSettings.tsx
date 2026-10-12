import { useState } from 'react';
import { Catalog, EditorConfiguration } from '../types/empiric';
import { ParameterEditor } from './EditorControls';
export function ModelParameters({
  catalog,
  config,
  change,
  varyingParameter,
}: {
  catalog: Catalog | null;
  varyingParameter?: string;
  config: EditorConfiguration;
  change: (values: Partial<EditorConfiguration>) => void;
}) {
  const [search, setSearch] = useState('');
  const removedTrainingControls = [
    'early_stopping',
    'early_stopping_rounds',
    'validation_fraction',
    'od_pval',
    'od_wait',
    'od_type',
    'use_best_model',
  ];
  const parameters = (
    catalog?.models[config.modelAlgorithm || ''] || []
  ).filter((p) => !removedTrainingControls.includes(p.name));
  const render = (p: (typeof parameters)[number]) =>
    p.editable === false ? (
      <label key={p.name}>
        {p.name}
        <input
          aria-label={p.name}
          disabled
          value={JSON.stringify(p.default) ?? 'Automatico'}
          title={p.reason || 'Controlled by the application'}
        />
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
