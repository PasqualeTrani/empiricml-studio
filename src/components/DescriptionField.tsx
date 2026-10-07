interface Props {
  id: string;
  label: string;
  rows: number;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  className: string;
}
export function DescriptionField({ id, label, onChange, ...input }: Props) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
      >
        {label}
      </label>
      <textarea
        {...input}
        id={id}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
