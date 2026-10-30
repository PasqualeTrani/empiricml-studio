import type { EtlOperation } from './types';
import { OperationIcon } from './OperationIcon';

export const ETL_DRAG_MIME = 'application/x-empiric-etl-operation';

const CATEGORY_LABELS: Record<string, string> = {
  source: 'Sorgente dati',
  columns: 'Colonne',
  filter: 'Filtro',
  rows: 'Righe',
  missing: 'Valori mancanti',
  text: 'Testo',
  date: 'Data / ora',
  join: 'Join e unione',
  aggregate: 'Aggregazione',
  window: 'Finestra',
  reshape: 'Reshape',
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] || 'Trasformazione';
}

export function EtlCatalog({
  catalog,
  onAdd,
}: {
  catalog: EtlOperation[];
  onAdd: (operation: string) => void;
}) {
  return (
    <div className="etl-catalog" role="group" aria-label="Catalogo Nodi">
      {catalog.map((item) => (
        <button
          key={item.operation}
          type="button"
          className="etl-catalog-button"
          aria-label={`Aggiungi ${item.label}`}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(ETL_DRAG_MIME, item.operation);
            event.dataTransfer.setData('text/plain', item.operation);
            event.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => onAdd(item.operation)}
        >
          <OperationIcon operation={item.operation} />
          <span className="etl-catalog-tooltip" role="tooltip">
            {item.label}
          </span>
        </button>
      ))}
    </div>
  );
}
