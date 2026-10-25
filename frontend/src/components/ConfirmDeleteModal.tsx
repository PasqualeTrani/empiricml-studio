import { useEffect, useRef, useState } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';
import { AlertTriangle, Trash2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  title: string;
  itemName: string;
  itemType: 'progetto' | 'laboratorio' | 'ETL' | 'connettore' | 'Dataset';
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
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  useEffect(() => {
    setConfirmation('');
    setError('');
  }, [isOpen, itemName, itemType]);
  useModalFocus(
    isOpen,
    () => {
      if (!submitting.current) onCancel();
    },
    cancelBtnRef,
  );
  const confirm = async () => {
    if (confirmation !== 'delete' || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (failure) {
      setError(String(failure));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      aria-describedby="confirm-delete-desc"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border p-6 shadow-2xl transition-all bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] border border-[var(--status-danger-fg)]/20">
            <AlertTriangle
              className="w-5 h-5 stroke-[2.2]"
              aria-hidden="true"
            />
          </div>
          <div className="flex-1">
            <h3
              id="confirm-delete-title"
              className="text-base font-bold text-[var(--text-primary)]"
            >
              {title}
            </h3>
            <p
              id="confirm-delete-desc"
              className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed"
            >
              Stai per eliminare definitivamente il {itemType}{' '}
              <strong className="text-[var(--text-primary)] font-semibold">
                "{itemName}"
              </strong>
              .{' '}
              {warningMessage ||
                'Questa operazione non può essere annullata e cancellerà tutti i dati correlati.'}
            </p>
          </div>
        </div>

        <label className="delete-confirmation">
          Digita delete per confermare
          <input
            value={confirmation}
            disabled={busy}
            autoComplete="off"
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">Eliminazione in corso…</p>}
        <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-3">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[44px] px-4 py-2.5 text-xs font-semibold rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={confirmation !== 'delete' || busy}
            className="min-h-[44px] px-4 py-2.5 text-xs font-semibold rounded-lg bg-[var(--status-danger-fg)] hover:opacity-90 active:scale-95 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-danger-fg)] transition-all flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Elimina definitivamente
          </button>
        </div>
      </div>
    </div>
  );
}
