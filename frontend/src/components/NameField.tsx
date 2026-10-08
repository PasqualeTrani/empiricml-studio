import { RefObject } from 'react';
interface Props {
  id: string;
  label: string;
  required?: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}
export function NameField({
  id,
  label,
  required,
  inputRef,
  placeholder,
  value,
  onChange,
}: Props) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
      >
        {label}{' '}
        {required && (
          <span className="text-[var(--status-danger-fg)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full min-h-[44px] px-3.5 py-2.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors"
      />
    </div>
  );
}
