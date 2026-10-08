import { Catalog } from '../types/empiric';
import { JsonField } from './EditorControls';

export function protocolPayload(data: FormData) {
  return Object.fromEntries(
    ['cvFolds', 'randomSeed', 'testSize']
      .filter((name) => data.has(name))
      .map((name) => [name, Number(data.get(name))]),
  );
}

export function ValidationFields({
  validation,
  setValidation,
  problem,
  windows,
  setWindows,
  catalog,
}: {
  validation: string;
  setValidation: (value: string) => void;
  problem: string;
  windows: string;
  setWindows: (value: string) => void;
  catalog: Catalog | null;
}) {
  const parameters =
    catalog?.validationMethods?.find((method) => method.name === validation)
      ?.parameters || [];
  return (
    <>
      <label>
        Validazione
        <select
          value={validation}
          onChange={(e) => setValidation(e.target.value)}
        >
          {catalog?.validationMethods
            ?.filter((method) => method.problems.includes(problem))
            .map((method) => (
              <option key={method.name}>{method.name}</option>
            ))}
        </select>
      </label>
      {parameters.includes('cvFolds') && (
        <label>
          Fold
          <input
            name="cvFolds"
            type="number"
            min={2}
            max={30}
            defaultValue={5}
            required
          />
        </label>
      )}
      {parameters.includes('randomSeed') && (
        <label>
          Seed casuale
          <input name="randomSeed" type="number" defaultValue={42} required />
        </label>
      )}
      {parameters.includes('testSize') && (
        <label>
          Frazione di test
          <input
            name="testSize"
            type="number"
            min={0}
            max={1}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber;
              event.currentTarget.setCustomValidity(
                value > 0 && value < 1
                  ? ''
                  : 'Usa una frazione strettamente compresa fra 0 e 1.',
              );
            }}
            step="any"
            defaultValue={0.2}
            required
          />
        </label>
      )}
      {parameters.includes('groupColumn') && (
        <label>
          Colonna gruppo
          <input name="group" required />
        </label>
      )}
      {parameters.includes('dateColumn') && (
        <label>
          Colonna data
          <input name="date" required />
        </label>
      )}
      {parameters.includes('windows') && (
        <JsonField
          label="Finestre: [[inizio training, fine training, inizio validazione, fine validazione]]"
          value={windows}
          onChange={setWindows}
        />
      )}
    </>
  );
}
