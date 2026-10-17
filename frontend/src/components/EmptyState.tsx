import { ReactNode } from 'react';
import { Video as LucideIcon } from 'lucide-react';

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
  secondaryAction?: { label: string; onClick: () => void };
}) {
  return (
    <div
      role="status"
      className="p-12 text-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
    >
      <div className="w-12 h-12 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] mx-auto">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          {title}
        </h2>
        <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      </div>
      {(action || secondaryAction) && (
        <div className="flex items-center justify-center gap-3 flex-wrap">
          {action && <EmptyStateButton action={action} />}
          {secondaryAction && (
            <EmptyStateSecondaryButton action={secondaryAction} />
          )}
        </div>
      )}
    </div>
  );
}

function EmptyStateButton({
  action,
}: {
  action: { label: string; onClick: () => void };
}): ReactNode {
  return (
    <button
      onClick={action.onClick}
      className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      {action.label}
    </button>
  );
}

function EmptyStateSecondaryButton({
  action,
}: {
  action: { label: string; onClick: () => void };
}): ReactNode {
  return (
    <button
      onClick={action.onClick}
      className="min-h-[44px] px-4 py-2.5 text-xs font-semibold rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors cursor-pointer"
    >
      {action.label}
    </button>
  );
}
