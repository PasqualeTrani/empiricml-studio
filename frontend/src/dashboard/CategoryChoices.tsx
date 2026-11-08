import { useState } from 'react';
import type { FilterContextValue } from './FilterItem';
import { useFilterOptions } from './useFilterOptions';
import type { Item, Scalar } from './types';
export function CategoryChoices({
  item,
  context,
  selected,
  onChange,
}: {
  item: Item;
  context: FilterContextValue;
  selected: Scalar[];
  onChange: (values: Scalar[]) => void;
}) {
  const [search, setSearch] = useState('');
  const { state, offset, setOffset, retry } = useFilterOptions(
    item,
    context,
    search,
  );
  return (
    <div className="dashboard-filter-options">
      <input
        type="search"
        aria-label={`Cerca valori: ${item.title}`}
        placeholder="Cerca valori…"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setOffset(0);
        }}
      />
      {selected.length > 0 && (
        <button onClick={() => onChange([])}>
          Azzera filtro ({selected.length})
        </button>
      )}
      <div className="dashboard-filter-choices">
        {state.values.map((value) => (
          <label key={JSON.stringify(value)}>
            <input
              type="checkbox"
              checked={selected.includes(value)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, value]
                    : selected.filter((v) => v !== value),
                )
              }
            />
            {value === null ? '(Mancante)' : String(value)}
          </label>
        ))}
      </div>
      {state.loading && <span role="status">Caricamento valori…</span>}
      {state.error && (
        <p role="alert">
          {state.error} <button onClick={() => retry()}>Riprova</button>
        </p>
      )}
      {!state.loading && !state.error && state.values.length === 0 && (
        <p>Nessun valore trovato.</p>
      )}
      {state.hasMore && (
        <button
          disabled={state.loading || !!state.error}
          onClick={() => setOffset(offset + 100)}
        >
          Altri valori
        </button>
      )}
    </div>
  );
}
