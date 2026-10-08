import { FeaturePicker, FeaturePickerProps } from './FeaturePicker';

export function FeaturePairs({
  pairs,
  onChange,
  ...props
}: Omit<FeaturePickerProps, 'values' | 'onChange' | 'label'> & {
  pairs: string[][];
  onChange: (pairs: string[][]) => void;
}) {
  return (
    <fieldset>
      <legend>Coppie di feature</legend>
      {pairs.map((pair, index) => (
        <div key={index}>
          <FeaturePicker
            {...props}
            label={`Coppia ${index + 1}`}
            limit={2}
            values={pair}
            onChange={(value) =>
              onChange(pairs.map((old, i) => (i === index ? value : old)))
            }
          />
          <button
            type="button"
            onClick={() => onChange(pairs.filter((_, i) => i !== index))}
          >
            Rimuovi coppia {index + 1}
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...pairs, []])}>
        Aggiungi coppia
      </button>
    </fieldset>
  );
}
