import { useState } from 'react';
import { FeaturePickerProps } from './FeaturePicker';

export function StepFeatureGrid({
  label,
  values,
  available,
  generated = [],
  status,
  limit,
  onChange,
}: FeaturePickerProps) {
  const [query, setQuery] = useState('');
  const matches = [...new Set([...available, ...values])].filter((name) =>
    name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <fieldset className="step-features">
      <legend>{label}</legend>
      <p>
        {values.length} selezionate{limit ? ` / ${limit}` : ''}
      </p>
      <input
        type="search"
        aria-label={`${label}: cerca`}
        placeholder="Cerca colonne…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {status && <p role="status">{status}</p>}
      <div className="step-feature-grid">
        {matches.map((name) => {
          const selected = values.includes(name);
          const unavailable = !available.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-label={name}
              aria-pressed={selected}
              disabled={
                !selected &&
                (!!status || (limit !== undefined && values.length >= limit))
              }
              onClick={() =>
                onChange(
                  selected
                    ? values.filter((value) => value !== name)
                    : [...values, name],
                )
              }
            >
              <span>{name}</span>
              {selected && (
                <small>Selezionata · {values.indexOf(name) + 1}</small>
              )}
              {generated.includes(name) && <small>Generata</small>}
              {unavailable && (
                <small>
                  {status ? 'Da verificare' : 'Non disponibile'} · clic per
                  rimuovere
                </small>
              )}
            </button>
          );
        })}
      </div>
      {!matches.length && !status && <p>Nessuna colonna corrispondente.</p>}
    </fieldset>
  );
}
