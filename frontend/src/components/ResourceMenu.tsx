import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

export interface ResourceAction {
  label: string;
  href?: string;
  run?: () => void;
  disabled?: boolean;
  explanation?: string;
}

export function ResourceMenu({
  actions,
  x,
  y,
  onClose,
}: {
  actions: ResourceAction[];
  x: number;
  y: number;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onClose);
  dismiss.current = onClose;
  useLayoutEffect(() => {
    const menu = ref.current!;
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
    menu.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const outside = (event: PointerEvent) => {
      if (!menu.contains(event.target as Node)) dismiss.current();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [x, y]);
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Azioni risorsa"
      className="resource-menu"
      onKeyDown={(event) => handleMenuKey(event, ref.current!, onClose)}
    >
      {actions.map((action) =>
        action.href && !action.disabled ? (
          <a
            key={action.label}
            role="menuitem"
            href={action.href}
            download
            onClick={onClose}
          >
            {action.label}
          </a>
        ) : (
          <button
            key={action.label}
            role="menuitem"
            aria-disabled={action.disabled || undefined}
            title={action.explanation}
            onClick={() => {
              if (!action.disabled) {
                onClose();
                action.run?.();
              }
            }}
          >
            {action.label}
            {action.explanation && <small>{action.explanation}</small>}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

function handleMenuKey(
  event: KeyboardEvent,
  menu: HTMLElement,
  onClose: () => void,
) {
  const buttons = Array.from(
    menu.querySelectorAll<HTMLElement>('[role=menuitem]'),
  );
  const index = buttons.indexOf(document.activeElement as HTMLElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    buttons[
      (index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) %
        buttons.length
    ]?.focus();
  }
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus();
  }
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }
}
