import { JsonField } from './EditorControls';
export function ValidationFields({
  validation,
  setValidation,
  problem,
  windows,
  setWindows,
}: {
  validation: string;
  setValidation: (value: string) => void;
  problem: string;
  windows: string;
  setWindows: (value: string) => void;
}) {
  return (
    <>
      {' '}
      <label>
        Validation
        <select
          value={validation}
          onChange={(e) => setValidation(e.target.value)}
        >
          {[
            'KFold',
            ...(problem === 'binary' ? ['StratifiedKFold'] : []),
            'GroupKFold',
            'RepeatedKFold',
            'TimeSeriesSplit',
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label>
        Folds
        <input
          name="folds"
          type="number"
          min={2}
          max={30}
          defaultValue={5}
          required
        />
      </label>
      <label>
        Random seed
        <input name="seed" type="number" defaultValue={42} required />
      </label>
      {validation === 'RepeatedKFold' && (
        <label>
          Repetitions
          <input
            name="repetitions"
            type="number"
            defaultValue={2}
            min={1}
            required
          />
        </label>
      )}
      {validation === 'GroupKFold' && (
        <label>
          Group column
          <input name="group" required />
        </label>
      )}
      {validation === 'TimeSeriesSplit' && (
        <>
          <label>
            Date column
            <input name="date" required />
          </label>
          <JsonField
            label="Windows: [[train start, train end, validation start, validation end]]"
            value={windows}
            onChange={setWindows}
          />
        </>
      )}
    </>
  );
}
