import { ReactNode, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useModalFocus } from '../hooks/useModalFocus';
import { revealInvalidField } from './revealInvalidField';

export function CanvasDialog({
  title,
  children,
  onClose,
  onConfirm,
  onRemove,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  onConfirm?: () => void;
  onRemove?: () => void;
}) {
  const focus = useRef<HTMLButtonElement>(null);
  useModalFocus(true, onClose, focus);
  return createPortal(
    <div
      className="editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <form
        className="editor-panel canvas-dialog"
        onInvalidCapture={revealInvalidField}
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm?.();
        }}
      >
        <header>
          <h2>{title}</h2>
          <button ref={focus} type="button" onClick={onClose}>
            {onConfirm ? 'Annulla' : 'Chiudi'}
          </button>
        </header>
        <div className="canvas-dialog-body">{children}</div>
        <footer>
          {onRemove && (
            <button type="button" onClick={onRemove}>
              Rimuovi passaggio
            </button>
          )}
          {onConfirm && <button className="primary-action">Conferma</button>}
        </footer>
      </form>
    </div>,
    document.body,
  );
}
