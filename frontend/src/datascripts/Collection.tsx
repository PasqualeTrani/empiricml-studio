import { GitBranch } from 'lucide-react';
import { MetaRows } from '../etl/DataCards';
import { CardDeleteButton } from '../components/CardDeleteButton';
import { formatTimestamp } from '../components/formatTimestamp';
import type { DatascriptSummary } from './types';

export function Collection({
  items,
  onOpen,
  onDelete,
}: {
  items: DatascriptSummary[];
  onOpen: (id: string) => void;
  onDelete: (item: DatascriptSummary) => void;
}) {
  if (!items.length)
    return (
      <div className="card p-12 text-center">
        <h3>Nessun Datascript</h3>
        <p>Crea un Dataset da una connessione o dal tuo codice Python.</p>
      </div>
    );
  return (
    <div className="collection-grid etl-resource-grid">
      {items.map((item) => (
        <article
          key={item.id}
          className="card card-hover p-4 group"
          onClick={() => onOpen(item.id)}
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
              <GitBranch
                size={18}
                className="text-amber-400"
                aria-hidden="true"
              />
            </div>
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left font-semibold text-slate-100 group-hover:text-primary"
            >
              {item.name}
            </button>
            <CardDeleteButton
              onDelete={() => onDelete(item)}
              aria-label={`Elimina Datascript ${item.name}`}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-500 hover:text-error p-1 rounded-md transition"
            />
          </div>
          {item.description && (
            <p className="text-sm text-slate-400 mt-2">{item.description}</p>
          )}
          <MetaRows
            rows={[
              ['Creato il', formatTimestamp(item.createdAt)],
              [
                'Ultimo lancio',
                item.lastStartedAt
                  ? formatTimestamp(item.lastStartedAt)
                  : 'Mai',
              ],
            ]}
          />
        </article>
      ))}
    </div>
  );
}
