import { useEffect, useRef, useState } from 'react';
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
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const buttons = item.filter?.display === 'buttons';
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const { state, offset, setOffset, retry } = useFilterOptions(
    item,
    context,
    search,
  );
  return (
    <div
      ref={root}
      className="dashboard-filter-options"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      {!buttons && (
        <button
          ref={trigger}
          aria-label={`Valori: ${item.title}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {selected.length
            ? selected.map(valueLabel).join(', ')
            : 'Seleziona valori…'}
        </button>
      )}
      {selected.length > 0 && (
        <button onClick={() => onChange([])}>
          Azzera filtro ({selected.length})
        </button>
      )}
      {(buttons || open) && (
        <div className="dashboard-filter-menu">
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
          <ChoiceList
            values={state.values}
            selected={selected}
            buttons={buttons}
            onChange={onChange}
          />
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
      )}
    </div>
  );
}

function valueLabel(value: Scalar) {
  return value === null ? '(Mancante)' : String(value);
}
function toggleValue(selected: Scalar[], value: Scalar) {
  return selected.includes(value)
    ? selected.filter((v) => v !== value)
    : [...selected, value];
}

function ChoiceList({
  values,
  selected,
  buttons,
  onChange,
}: {
  values: Scalar[];
  selected: Scalar[];
  buttons: boolean;
  onChange: (values: Scalar[]) => void;
}) {
  return (
    <div className="dashboard-filter-choices">
      {values.map((value) =>
        buttons ? (
          <button
            key={JSON.stringify(value)}
            aria-pressed={selected.includes(value)}
            onClick={() => onChange(toggleValue(selected, value))}
          >
            {valueLabel(value)}
          </button>
        ) : (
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
            {valueLabel(value)}
          </label>
        ),
      )}
    </div>
  );
}
