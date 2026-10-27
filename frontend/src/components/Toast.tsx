import {
  CircleAlert as AlertCircle,
  CircleCheck as CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import { useEffect } from 'react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface Props {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: Props) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss(toast.id);
    }, 4500);
    return () => clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const icons = {
    success: (
      <CheckCircle2
        className="w-5 h-5 shrink-0 text-[var(--status-success-fg)]"
        aria-hidden="true"
      />
    ),
    error: (
      <AlertCircle
        className="w-5 h-5 shrink-0 text-[var(--status-danger-fg)]"
        aria-hidden="true"
      />
    ),
    info: (
      <Info
        className="w-5 h-5 shrink-0 text-[var(--accent-primary)]"
        aria-hidden="true"
      />
    ),
  };

  return (
    <div
      role="alert"
      className="toast-item pointer-events-auto flex items-start gap-3 p-4 rounded-xl border shadow-lg transition-all bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]"
    >
      {icons[toast.type]}
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
          {toast.title}
        </h4>
        {toast.description && (
          <p className="text-xs text-[var(--text-muted)] mt-1 leading-normal">
            {toast.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Chiudi notifica"
        className="p-1 -mr-1 -mt-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-w-[28px] min-h-[28px] flex items-center justify-center cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
