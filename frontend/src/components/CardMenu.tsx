import { useEffect, useRef, useState } from 'react';
import { MoreVertical, ArrowRight, Trash2 } from 'lucide-react';

export function CardMenu({
  name,
  onOpen,
  onDelete,
}: {
  name: string;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div
      className="card-menu"
      ref={root}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="icon-button"
        aria-label={`Azioni ${name}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreVertical size={20} />
      </button>
      {open && (
        <div
          className="card-menu-actions"
          role="group"
          aria-label={`Azioni ${name}`}
        >
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpen();
            }}
          >
            <ArrowRight size={16} /> Visualizza dettagli
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            <Trash2 size={16} /> Elimina {name}
          </button>
        </div>
      )}
    </div>
  );
}
