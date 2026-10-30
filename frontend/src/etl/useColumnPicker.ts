import { useEffect, useId, useRef, useState } from 'react';
import type { Column } from '../types/empiric';

export function useColumnPicker(
  value: string,
  columns: Column[],
  onChange: (value: string) => void,
) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const available = columns.some((column) => column.name === value);
  const matches = columns.filter((column) =>
    column.name.toLowerCase().includes(query.toLowerCase()),
  );
  const options = [
    { value: '', label: 'Seleziona colonna' },
    ...(value && !available
      ? [{ value, label: `${value} · Non disponibile` }]
      : []),
    ...matches.map((column) => ({ value: column.name, label: column.name })),
  ];
  const activeIndex = Math.min(active, options.length - 1);

  useEffect(() => {
    if (open) {
      search.current?.focus();
      search.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [open]);

  useEffect(() => {
    if (open)
      document
        .getElementById(`${listId}-${activeIndex}`)
        ?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex, listId]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function choose(next: string) {
    onChange(next);
    close();
  }
  function show() {
    setQuery('');
    setActive(0);
    setOpen(true);
  }

  return {
    listId,
    trigger,
    search,
    open,
    setOpen,
    query,
    setQuery,
    setActive,
    available,
    matches,
    options,
    activeIndex,
    close,
    choose,
    show,
  };
}
