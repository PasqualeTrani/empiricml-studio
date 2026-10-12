import { ReactNode, useRef } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';
import { revealInvalidField } from './revealInvalidField';

export function CanvasDialog({
  title,
  children,
  onClose,
  onConfirm,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const focus = useRef<HTMLButtonElement>(null);
  useModalFocus(true, onClose, focus);
  return (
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
          onConfirm();
        }}
      >
        <header>
          <h2>{title}</h2>
          <button ref={focus} type="button" onClick={onClose}>
            Annulla
          </button>
        </header>
        <div className="canvas-dialog-body">{children}</div>
        <footer>
          <button className="primary-action">Conferma</button>
        </footer>
      </form>
    </div>
  );
}
