import { useState } from 'react';

export function comparisonPayload(data: FormData) {
  const comparisonMode = data.get('comparison');
  return {
    comparisonMode,
    allowedWorseFolds: Number(data.get('worseFolds')),
    ...(comparisonMode === 'threshold'
      ? { thresholdPercent: Number(data.get('threshold')) }
      : {
          alpha: Number(data.get('alpha')) / 100,
          permutations: Number(data.get('permutations')),
        }),
  };
}

export function ComparisonFields() {
  const [mode, setMode] = useState('threshold');
  return (
    <fieldset>
      <legend>Protocollo di confronto</legend>
      <label>
        Confronto
        <select
          name="comparison"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="threshold">Soglia percentuale</option>
          <option value="statistical">Test di permutazione</option>
        </select>
      </label>
      <fieldset hidden={mode !== 'threshold'} disabled={mode !== 'threshold'}>
        <label>
          Miglioramento minimo (%)
          <input
            name="threshold"
            type="number"
            min={0}
            step="any"
            defaultValue={1.5}
            required
          />
        </label>
      </fieldset>
      <fieldset
        hidden={mode !== 'statistical'}
        disabled={mode !== 'statistical'}
      >
        <label>
          Alpha (%)
          <input
            name="alpha"
            type="number"
            min={0}
            max={100}
            step="any"
            defaultValue={5}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber;
              event.currentTarget.setCustomValidity(
                value > 0 && value < 100
                  ? ''
                  : 'Usa una percentuale strettamente compresa fra 0 e 100.',
              );
            }}
            required
          />
        </label>
        <label>
          Permutazioni
          <input
            name="permutations"
            type="number"
            min={20}
            max={10000}
            defaultValue={200}
            required
          />
        </label>
      </fieldset>
      <label>
        Fold peggiori consentiti
        <input
          name="worseFolds"
          type="number"
          min={0}
          defaultValue={1}
          required
        />
      </label>
      <p>
        Tutte le metriche selezionate devono superare il criterio. Baseline
        disattivate.
      </p>
    </fieldset>
  );
}
