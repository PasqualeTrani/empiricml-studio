export function ComparisonFields() {
  return (
    <fieldset>
      <legend>Comparison protocol</legend>
      <label>
        Comparison
        <select name="comparison">
          <option value="threshold">Percentage threshold</option>
          <option value="statistical">Native permutation test</option>
        </select>
      </label>
      <label>
        Minimum improvement (%)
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
        Permutations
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
        Allowed worse folds
        <input
          name="worseFolds"
          type="number"
          min={0}
          defaultValue={1}
          required
        />
      </label>
      <p>All selected metrics must pass. Baselines are disabled.</p>
    </fieldset>
  );
}
