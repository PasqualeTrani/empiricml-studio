import { useColumnPicker } from './useColumnPicker';
import { ChevronDown } from 'lucide-react';
import type { Column } from '../types/empiric';

export function ColumnPicker({
  value,
  columns,
  onChange,
  label = 'Colonna',
  id,
}: {
  value: string;
  columns: Column[];
  onChange: (value: string) => void;
  label?: string;
  id?: string;
}) {
  const picker = useColumnPicker(value, columns, onChange);
  const { listId, trigger, open, setOpen, available, close, show } = picker;

  return (
    <div
      className="etl-column-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-haspopup="listbox"
        aria-invalid={!!value && !available}
        className="etl-column-trigger"
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            show();
          }
        }}
      >
        <span>{selectionLabel(value, available)}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && <ColumnMenu picker={picker} label={label} value={value} />}
    </div>
  );
}

function ColumnMenu({
  picker,
  label,
  value,
}: {
  picker: ReturnType<typeof useColumnPicker>;
  label: string;
  value: string;
}) {
  const {
    listId,
    search,
    query,
    setQuery,
    setActive,
    activeIndex,
    options,
    matches,
    choose,
    close,
  } = picker;
  return (
    <div className="etl-column-menu">
      <input
        ref={search}
        type="search"
        aria-label={`Cerca ${label}`}
        aria-controls={listId}
        aria-activedescendant={`${listId}-${activeIndex}`}
        placeholder="Cerca colonne…"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Tab' && event.shiftKey) {
            event.preventDefault();
            close();
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            choose(options[activeIndex].value);
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setActive(
              (activeIndex +
                (event.key === 'ArrowDown' ? 1 : -1) +
                options.length) %
                options.length,
            );
          }
        }}
      />
      <div
        id={listId}
        role="listbox"
        aria-label={label}
        className="etl-column-options"
      >
        {options.map((option, index) => (
          <div
            key={option.value}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={option.value === value}
            className={activeIndex === index ? 'active' : ''}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(option.value)}
          >
            {option.label}
          </div>
        ))}
        {!matches.length && <p role="status">Nessuna colonna trovata.</p>}
      </div>
    </div>
  );
}

function selectionLabel(value: string, available: boolean) {
  if (!value) return 'Seleziona colonna';
  return available ? value : `${value} · Non disponibile`;
}
