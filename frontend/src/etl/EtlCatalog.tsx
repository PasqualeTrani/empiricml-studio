import {
  ArrowUpDown,
  BarChart3,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Database,
  Filter,
  GitMerge,
  Plus,
  Table2,
} from 'lucide-react';
import { useState } from 'react';
import type { EtlOperation } from './types';

export const ETL_DRAG_MIME = 'application/x-empiric-etl-operation';

export const CATEGORY_GROUPS: Array<{
  id: string;
  label: string;
  categories: string[];
}> = [
  { id: 'all', label: 'Tutti', categories: [] },
  { id: 'source', label: 'Sorgenti', categories: ['source'] },
  { id: 'join', label: 'Join e unione', categories: ['join'] },
  { id: 'filter', label: 'Filtro e righe', categories: ['filter', 'rows'] },
  { id: 'columns', label: 'Colonne', categories: ['columns'] },
  { id: 'missing', label: 'Valori mancanti', categories: ['missing'] },
  { id: 'text-date', label: 'Testo e date', categories: ['text', 'date'] },
  {
    id: 'aggregate',
    label: 'Aggregazione e finestra',
    categories: ['aggregate', 'window'],
  },
  { id: 'reshape', label: 'Reshape', categories: ['reshape'] },
];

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

const ICON_BY_CATEGORY: Record<string, typeof Database> = {
  source: Database,
  join: GitMerge,
  filter: Filter,
  rows: ArrowUpDown,
  missing: ArrowUpDown,
  text: CalendarClock,
  date: CalendarClock,
  aggregate: BarChart3,
  window: BarChart3,
  reshape: Table2,
  columns: Columns3,
};

export function OperationIcon({
  operation,
  category,
  size = 18,
}: {
  operation: string;
  category: string;
  size?: number;
}) {
  const Icon =
    operation === 'extract'
      ? Database
      : operation === 'filter'
        ? Filter
        : ICON_BY_CATEGORY[category] || Columns3;
  return <Icon size={size} aria-hidden="true" />;
}

export function EtlCatalog({
  catalog,
  onAdd,
}: {
  catalog: EtlOperation[];
  onAdd: (operation: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');

  const activeGroup = CATEGORY_GROUPS.find((item) => item.id === group);
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = catalog.filter((item) => {
    const matchesGroup =
      !activeGroup?.categories.length ||
      activeGroup.categories.includes(item.category);
    const matchesQuery =
      !normalizedQuery ||
      item.label.toLowerCase().includes(normalizedQuery) ||
      item.operation.toLowerCase().includes(normalizedQuery) ||
      categoryLabel(item.category).toLowerCase().includes(normalizedQuery);
    return matchesGroup && matchesQuery;
  });

  return (
    <aside
      className={`etl-catalog${collapsed ? ' collapsed' : ''}`}
      aria-label="Catalogo Nodi"
    >
      <header className="etl-catalog-header">
        <h2 hidden={collapsed}>Catalogo Nodi</h2>
        <button
          type="button"
          className="etl-catalog-toggle"
          aria-label={collapsed ? 'Mostra catalogo' : 'Nascondi catalogo'}
          title={collapsed ? 'Mostra catalogo' : 'Nascondi catalogo'}
          aria-expanded={!collapsed}
          aria-controls="etl-catalog-body"
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
      </header>
      <div
        id="etl-catalog-body"
        className="etl-catalog-body"
        hidden={collapsed}
      >
        <p className="etl-catalog-hint">
          Trascina un nodo sul canvas oppure clicca per aggiungerlo.
        </p>
        <label className="etl-catalog-search">
          Cerca nel catalogo
          <input
            type="search"
            placeholder="Es. Extract, Join, Filtra…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div
          className="etl-catalog-groups"
          role="group"
          aria-label="Categorie nodi"
        >
          {CATEGORY_GROUPS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="etl-catalog-chip"
              aria-pressed={group === item.id}
              onClick={() => setGroup(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="etl-catalog-list" role="list">
          {filtered.map((item) => (
            <div
              key={item.operation}
              role="listitem"
              className={`etl-catalog-card etl-category-${item.category}`}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(ETL_DRAG_MIME, item.operation);
                event.dataTransfer.setData('text/plain', item.operation);
                event.dataTransfer.effectAllowed = 'copy';
              }}
            >
              <button
                type="button"
                className="etl-catalog-card-btn"
                aria-label={`Aggiungi ${item.label}`}
                onClick={() => onAdd(item.operation)}
              >
                <span className="etl-catalog-card-icon">
                  <OperationIcon
                    operation={item.operation}
                    category={item.category}
                    size={18}
                  />
                </span>
                <span className="etl-catalog-card-text">
                  <strong>{item.label}</strong>
                  <small>{categoryLabel(item.category)}</small>
                </span>
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
          {!filtered.length && (
            <p className="etl-catalog-empty">Nessun nodo trovato.</p>
          )}
        </div>
      </div>
    </aside>
  );
}
