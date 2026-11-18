import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useModalFocus } from '../hooks/useModalFocus';
import { navigateStudio } from '../knowledge/navigation';

export function ResourceWindow({
  title,
  onClose,
  children,
  busy = false,
  onEscape,
  returnFocus,
  compact = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
  onEscape?: () => void;
  returnFocus?: HTMLElement | null;
  compact?: boolean;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const dismiss = () => {
    if (!busy) void navigateStudio(onClose);
  };
  useModalFocus(
    true,
    () => {
      if (onEscape && !busy) onEscape();
      else dismiss();
    },
    close,
    returnFocus,
  );
  return createPortal(
    <div className="resource-window-backdrop">
      <section
        className={`resource-window${compact ? ' resource-window-compact' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <button
          ref={close}
          className="resource-window-close"
          aria-label="Chiudi finestra"
          title="Chiudi finestra"
          disabled={busy}
          onClick={dismiss}
        >
          <X size={24} />
        </button>
        <div className="resource-window-content">{children}</div>
      </section>
    </div>,
    document.body,
  );
}
