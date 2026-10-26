import { useRef, useState } from 'react';
import type { Definition } from './types';

export function useDiagramHistory(
  initial: Definition,
  onChange: (next: Definition) => void,
) {
  const [value, setValue] = useState(initial);
  const present = useRef(initial);
  const past = useRef<Definition[]>([]);
  const future = useRef<Definition[]>([]);
  const group = useRef<Definition | null>(null);
  const [, render] = useState(0);
  const publish = (next: Definition) => {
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
    current: () => present.current,
    change: (next: Definition) => {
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
