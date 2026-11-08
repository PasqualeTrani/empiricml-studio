import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
export interface MenuAction {
  label: string;
  disabled?: boolean;
  run: () => void;
}
export interface MenuPosition {
  x: number;
  y: number;
  anchor: HTMLElement;
}
export function ContextMenu({
  position,
  actions,
  onClose,
}: {
  position: MenuPosition;
  actions: MenuAction[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current!;
    const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(position.x, window.innerWidth - bounds.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(position.y, window.innerHeight - bounds.height - 8))}px`;
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return () => {
      if (position.anchor.isConnected)
        position.anchor.focus({ preventScroll: true });
    };
  }, [position]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [onClose]);
  return createPortal(
    <div
      ref={ref}
      role="menu"
      className="dashboard-context-menu"
      style={{ left: position.x, top: position.y }}
      onKeyDown={(event) => menuKey(event, onClose)}
    >
      {actions.map((action) => (
        <button
          key={action.label}
          role="menuitem"
          disabled={action.disabled}
          onClick={() => {
            onClose();
            action.run();
          }}
        >
          {action.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}

function menuKey(event: KeyboardEvent<HTMLDivElement>, onClose: () => void) {
  event.stopPropagation();
  if (['Escape', 'Tab'].includes(event.key)) {
    event.preventDefault();
    onClose();
    return;
  }
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    ),
  );
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const positions: Record<string, number> = {
    Home: 0,
    End: buttons.length - 1,
    ArrowDown: (index + 1) % buttons.length,
    ArrowUp: (index - 1 + buttons.length) % buttons.length,
  };
  if (event.key in positions) {
    event.preventDefault();
    buttons[positions[event.key]]?.focus();
  }
}
