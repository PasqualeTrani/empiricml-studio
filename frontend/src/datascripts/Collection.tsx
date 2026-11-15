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
    <div className="etl-resource-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {items.map((item) => (
        <article
          key={item.id}
          className="card card-hover p-4 group"
          onClick={() => onOpen(item.id)}
        >
          <div className="flex items-start justify-between gap-3">
            <button type="button" className="text-left font-semibold">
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
          <dl className="text-xs mt-4 space-y-2">
            <div>
              <dt>Creato il</dt>
              <dd>{formatTimestamp(item.createdAt)}</dd>
            </div>
            <div>
              <dt>Ultimo lancio</dt>
              <dd>
                {item.lastStartedAt
                  ? formatTimestamp(item.lastStartedAt)
                  : 'Mai'}
              </dd>
            </div>
          </dl>
        </article>
      ))}
    </div>
  );
}
