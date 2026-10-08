export function ComparisonFields() {
  return (
    <fieldset>
      <legend>Protocollo di confronto</legend>
      <label>
        Confronto
        <select name="comparison">
          <option value="threshold">Soglia percentuale</option>
          <option value="statistical">Test di permutazione</option>
        </select>
      </label>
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
      <label>
        Alpha
        <input
          name="alpha"
          type="number"
          min={0.001}
          max={0.999}
          step="any"
          defaultValue={0.05}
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
