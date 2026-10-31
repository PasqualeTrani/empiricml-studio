import { useRef, useState } from 'react';

export function useDiagramHistory<T>(initial: T, onChange: (next: T) => void) {
  const [value, setValue] = useState(initial);
  const present = useRef(initial);
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const group = useRef<T | null>(null);
  const [, render] = useState(0);
  const publish = (next: T) => {
    present.current = next;
    setValue(next);
    onChange(next);
  };
  const end = () => {
    if (
      group.current &&
      JSON.stringify(group.current) !== JSON.stringify(present.current)
    ) {
      past.current = [...past.current.slice(-99), group.current];
      future.current = [];
    }
    group.current = null;
    render((value) => value + 1);
  };
  return {
    value,
    replace: (next: T) => {
      present.current = next;
      setValue(next);
    },
    current: () => present.current,
    change: (next: T) => {
      if (JSON.stringify(next) === JSON.stringify(present.current)) return;
      if (!group.current) {
        past.current = [...past.current.slice(-99), present.current];
        future.current = [];
      }
      publish(next);
    },
    begin: () => {
      if (!group.current) group.current = present.current;
    },
    end,
    undo: () => {
      end();
      const previous = past.current.pop();
      if (previous) {
        future.current.push(present.current);
        publish(previous);
      }
    },
    redo: () => {
      end();
      const next = future.current.pop();
      if (next) {
        past.current.push(present.current);
        publish(next);
      }
    },
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
