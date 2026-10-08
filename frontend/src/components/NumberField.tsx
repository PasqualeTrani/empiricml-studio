import { InputHTMLAttributes } from 'react';
interface Props
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  onChange: (value: number) => void;
}
export function NumberField({ label, onChange, ...input }: Props) {
  return (
    <div>
      <label
        htmlFor={input.id}
        className="block text-[11px] text-[var(--text-muted)] mb-1"
      >
        {label}
      </label>
      <input
        {...input}
        type="number"
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-mono"
      />
    </div>
  );
}
