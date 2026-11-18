import { useState } from 'react';
import { HpoSettings, ManualAlgorithm, Parameter } from '../types/empiric';
import { AlgorithmParameter } from './AlgorithmParameter';

export function AlgorithmFields({
  algorithm,
  search,
  parameters,
  onChange,
  fixedOnly = false,
}: {
  fixedOnly?: boolean;
  algorithm: ManualAlgorithm;
  search: HpoSettings;
  parameters: Parameter[];
  onChange: (value: ManualAlgorithm) => void;
}) {
  const [query, setQuery] = useState('');
  const renderParameter = (p: Parameter) => (
    <AlgorithmParameter
      key={p.name}
      parameter={p}
      fixedOnly={fixedOnly}
      fixed={algorithm.hyperparameters}
      candidates={search.parameters.find((v) => v.name === p.name)?.values}
      onChange={(mode, value) =>
        onChange(
          updateAlgorithmParameter(algorithm, search, {
            name: p.name,
            mode,
            value,
          }),
        )
      }
    />
  );
  return (
    <>
      <div className="parameter-grid">
        {parameters.filter((p) => !p.advanced).map(renderParameter)}
      </div>
      <details>
        <summary>Parametri avanzati</summary>
        <label>
          Cerca parametri
          <input value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="parameter-grid">
          {parameters
            .filter((p) => p.advanced && p.name.includes(query))
            .map(renderParameter)}
        </div>
      </details>
    </>
  );
}

function updateAlgorithmParameter(
  algorithm: ManualAlgorithm,
  search: HpoSettings,
  change: { name: string; mode: string; value: unknown },
): ManualAlgorithm {
  const hyperparameters = { ...algorithm.hyperparameters };
  delete hyperparameters[change.name];
  if (change.mode === 'fixed') hyperparameters[change.name] = change.value;
  const candidates = new Map(search.parameters.map((p) => [p.name, p.values]));
  if (change.mode === 'list')
    candidates.set(change.name, change.value as unknown[]);
  else candidates.delete(change.name);
  return {
    ...algorithm,
    hyperparameters,
    search: candidates.size
      ? {
          ...search,
          parameters: [...candidates].map(([name, values]) => ({
            name,
            values,
          })),
        }
      : undefined,
  };
}
