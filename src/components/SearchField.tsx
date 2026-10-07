import { Search, X } from 'lucide-react';
export const projectSearch = {
  id: 'search-projects',
  label: 'Cerca progetti per nome, descrizione o dataset',
  type: 'search',
  placeholder: 'Cerca progetti per nome, descrizione o dataset...',
  containerClass: 'relative flex-1 max-w-lg',
  iconClass:
    'absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none',
  inputClass:
    'w-full min-h-[44px] pl-10 pr-10 py-2.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors shadow-2xs',
  clearClass:
    'absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer',
  clearLabel: 'Cancella testo di ricerca',
  clearIconClass: 'w-3.5 h-3.5',
};
export const experimentSearch = {
  id: 'filter-experiments',
  label: 'Filtra esperimenti',
  type: 'text',
  placeholder: 'Filtra esperimenti...',
  containerClass: 'relative',
  iconClass:
    'absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none',
  inputClass:
    'w-48 sm:w-60 min-h-[36px] pl-8 pr-7 py-1.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors',
  clearClass:
    'absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)] cursor-pointer',
  clearLabel: 'Cancella filtro',
  clearIconClass: 'w-3 h-3',
};

interface Props {
  presentation: typeof projectSearch;
  value: string;
  onChange: (value: string) => void;
}
export function SearchField({ presentation, value, onChange }: Props) {
  const {
    id,
    label,
    type,
    placeholder,
    containerClass,
    iconClass,
    inputClass,
    clearClass,
    clearLabel,
    clearIconClass,
  } = presentation;
  return (
    <div className={containerClass}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search className={iconClass} aria-hidden="true" />
      <input
        id={id}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className={clearClass}
          aria-label={clearLabel}
        >
          <X className={clearIconClass} />
        </button>
      )}
    </div>
  );
}
