export interface Column {
  name: string;
  type: string;
}
export function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        key={value}
        defaultValue={value}
        onBlur={(e) =>
          onChange(Math.max(min, Math.min(max, Number(e.target.value))))
        }
      />
    </label>
  );
}
export function ColumnField({
  label,
  value,
  columns,
  onChange,
}: {
  label: string;
  value: string;
  columns: Column[];
  onChange: (value: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Seleziona…</option>
        {value && !columns.some((c) => c.name === value) && (
          <option value={value}>{value} (non disponibile)</option>
        )}
        {columns.map((c) => (
          <option key={c.name} value={c.name}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function ColumnsField({
  label,
  value,
  columns,
  onChange,
}: {
  label: string;
  value: string[];
  columns: Column[];
  onChange: (value: string[]) => void;
}) {
  return (
    <label>
      {label}
      <select
        multiple
        value={value}
        onChange={(e) =>
          onChange(
            Array.from(e.target.selectedOptions, (option) => option.value),
          )
        }
      >
        {[...new Set([...columns.map((c) => c.name), ...value])].map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
}
export function ChoiceField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <label>
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
