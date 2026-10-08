import { useEffect, useId, useRef, useState } from 'react';

export interface FeaturePickerProps {
  label: string;
  values: string[];
  available: string[];
  onChange: (values: string[]) => void;
  generated?: string[];
  status?: string;
  limit?: number;
}

export function FeaturePicker({
  label,
  values,
  available,
  onChange,
  generated = [],
  status,
  limit,
}: FeaturePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLFieldSetElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();
  const matches = [...new Set(available)].filter((name) =>
    name.toLowerCase().includes(query.toLowerCase()),
  );
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const select = (names: string[]) =>
    onChange([...new Set([...values, ...names])].slice(0, limit));
  const remove = (names: string[]) =>
    onChange(values.filter((name) => !names.includes(name)));
  return (
    <fieldset
      ref={root}
      className="feature-picker"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <legend>{label}</legend>
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {values.length} selezionate{limit ? ` / ${limit}` : ''} — Seleziona
        feature
      </button>
      <div className="feature-chips">
        {values.map((name, index) => (
          <span key={name} className="feature-chip">
            {limit ? `${index + 1}. ` : ''}
            {name}
            {!status && !available.includes(name) && (
              <small>Non disponibile</small>
            )}
            <button
              type="button"
              aria-label={`Rimuovi ${name}`}
              onClick={() => remove([name])}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      {status && <p role="status">{status}</p>}
      {open && (
        <div id={id} className="feature-panel">
          <input
            ref={search}
            type="search"
            aria-label={`${label}: cerca`}
            placeholder="Cerca colonne…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="feature-actions">
            <button
              type="button"
              disabled={!!status}
              onClick={() => select(matches)}
            >
              Seleziona risultati
            </button>
            <button type="button" onClick={() => remove(matches)}>
              Deseleziona risultati
            </button>
          </div>
          <div className="feature-options">
            {matches.map((name) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={values.includes(name)}
                  disabled={selectionDisabled({ status, values, limit }, name)}
                  onChange={(e) =>
                    e.target.checked ? select([name]) : remove([name])
                  }
                />
                <span>{name}</span>
                {generated.includes(name) && <small>Generata</small>}
              </label>
            ))}
            {!matches.length && <p>Nessuna colonna corrispondente.</p>}
          </div>
        </div>
      )}
    </fieldset>
  );
}

function selectionDisabled(
  {
    status,
    values,
    limit,
  }: Pick<FeaturePickerProps, 'status' | 'values' | 'limit'>,
  name: string,
) {
  return (
    !!status ||
    (!values.includes(name) && limit !== undefined && values.length >= limit)
  );
}
