import { CheckCircle2, AlertCircle, PencilLine } from 'lucide-react';

export type ObjectStatus = 'active' | 'draft' | 'error';

const config: Record<
  ObjectStatus,
  { label: string; color: string; icon: typeof CheckCircle2 }
> = {
  active: {
    label: 'Attivo',
    color: 'text-success bg-success/10 border-success/25',
    icon: CheckCircle2,
  },
  draft: {
    label: 'Bozza',
    color: 'text-tertiary bg-tertiary/10 border-tertiary/25',
    icon: PencilLine,
  },
  error: {
    label: 'Errore',
    color: 'text-error bg-error/10 border-error/20',
    icon: AlertCircle,
  },
};

export function StatusBadge({ status }: { status: ObjectStatus }) {
  const c = config[status];
  const Icon = c.icon;
  return (
    <span className={`chip border ${c.color}`}>
      <Icon size={12} />
      {c.label}
    </span>
  );
}
