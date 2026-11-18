import { AlertTriangle } from 'lucide-react';
import { useRef, useState } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';

interface Props {
  isOpen: boolean;
  title: string;
  itemName: string;
  itemType: DeletableResource | 'pipeline';
  warningMessage?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDeleteModal({
  isOpen,
  title,
  itemName,
  itemType,
  warningMessage,
  onConfirm,
  onCancel,
}: Props) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const [confirmation, setConfirmation] = useState('');
  const [previousTarget, setPreviousTarget] = useState(
    `${itemType}:${itemName}`,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const target = `${itemType}:${itemName}`;
  if (target !== previousTarget) {
    setPreviousTarget(target);
    setConfirmation('');
    setError('');
  }
  const close = () => {
    if (pending) return;
    setConfirmation('');
    setError('');
    onCancel();
  };
  useModalFocus(isOpen, close, cancelButtonRef);

  if (!isOpen) return null;

  const requiresTyping = itemType === 'progetto';
  const confirmed = !requiresTyping || confirmation === 'delete';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      aria-describedby="confirm-delete-desc"
    >
      <div
        className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm"
        onClick={close}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-md card animate-scale-in overflow-hidden">
        <div className="flex items-start justify-between p-5 border-b border-ink-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-error/10 border border-error/25 flex items-center justify-center text-error shrink-0">
              <AlertTriangle size={20} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="confirm-delete-title"
                className="text-lg font-semibold text-slate-100"
              >
                {title}
              </h2>
              <p className="text-xs text-slate-400">
                Questa azione è irreversibile
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div
            id="confirm-delete-desc"
            className="space-y-2 text-sm text-slate-300 leading-relaxed"
          >
            <p>
              Stai per eliminare {itemType === 'schema' ? 'lo' : 'il'}{' '}
              {itemType}{' '}
              <span className="font-semibold text-slate-100">“{itemName}”</span>
              .
            </p>
            {warningMessage && (
              <p className="text-slate-400">{warningMessage}</p>
            )}
          </div>

          {requiresTyping && (
            <div className="delete-confirmation">
              <label
                htmlFor="confirm-delete-input"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                Digita <code className="font-mono text-error">delete</code> per
                confermare
              </label>
              <input
                id="confirm-delete-input"
                type="text"
                autoComplete="off"
                value={confirmation}
                disabled={pending}
                placeholder="delete"
                onChange={(event) => setConfirmation(event.target.value)}
                className="input font-mono"
              />
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="text-xs text-error bg-error/10 border border-error/20 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 p-5 border-t border-ink-700 bg-ink-900/50 rounded-b-xl">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={pending}
            onClick={close}
            className="btn-secondary"
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={!confirmed || pending}
            onClick={async () => {
              if (!confirmed || pending) return;
              setPending(true);
              setError('');
              try {
                await onConfirm();
              } catch (failure) {
                setError(failureMessage(failure));
              } finally {
                setPending(false);
              }
            }}
            className="btn bg-error text-white hover:bg-error/90 disabled:opacity-40"
          >
            Elimina definitivamente
          </button>
        </div>
      </div>
    </div>
  );
}

function failureMessage(failure: unknown) {
  return failure instanceof Error ? failure.message : String(failure);
}

export type DeletableResource =
  | 'progetto'
  | 'laboratorio'
  | 'ETL'
  | 'connettore'
  | 'Datascript'
  | 'Dataset'
  | 'file'
  | 'esperimento'
  | 'documento'
  | 'notebook'
  | 'schema'
  | 'dashboard';
