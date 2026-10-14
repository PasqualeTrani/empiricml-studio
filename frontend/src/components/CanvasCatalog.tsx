import {
  Database,
  Layers,
  Network,
  Target,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useDraggable } from '@dnd-kit/react';
import { useCardActivation } from '../hooks/useCardActivation';
import { usePipelineEditor } from '../hooks/usePipelineEditor';

export type CatalogKind = 'transformer' | 'feature' | 'model' | 'target';
export const catalogTitles: Record<CatalogKind, string> = {
  transformer: 'Preprocessing',
  feature: 'Features',
  model: 'Algoritmi',
  target: 'Trasformazioni Target',
};
export interface CatalogItem {
  name: string;
  detail?: string;
}
export type PipelineEditor = ReturnType<typeof usePipelineEditor>;

export function catalogItems(
  editor: PipelineEditor,
  kind: CatalogKind,
): CatalogItem[] {
  const { catalog, config, preview, dataset } = editor;
  if (kind === 'transformer') return catalog?.transformers || [];
  if (kind === 'model')
    return Object.keys(catalog?.models || {}).map((name) => ({ name }));
  if (kind === 'target')
    return [
      { name: 'Nessuna trasformazione', detail: 'Target originale' },
      ...(catalog?.targetTransforms || []).map((t) => ({
        name: t.name,
        detail: t.domain,
      })),
    ];
  const columns = config.steps.length
    ? preview?.steps[config.steps.length - 1]?.columns
    : dataset?.columns;
  return (columns || [])
    .filter((c) => editor.available(config.steps.length).includes(c.name))
    .map((c) => ({
      name: c.name,
      detail: `${c.type} · ${editor.generated(config.steps.length).includes(c.name) ? 'Generata' : 'Originale'}`,
    }));
}

export function CanvasCatalog({
  kind,
  items,
  onAdd,
  hidden,
  onToggle,
  query,
  onQueryChange,
  onCategory,
  targetDisabled = false,
}: {
  targetDisabled?: boolean;
  onCategory: (kind: CatalogKind | null) => void;
  kind: CatalogKind | null;
  items: CatalogItem[];
  onAdd: (name: string) => void;
  hidden: boolean;
  onToggle: () => void;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const matches = items.filter((item) =>
    item.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <aside
      className={`canvas-catalog${hidden ? ' collapsed' : ''}`}
      aria-label={kind ? `Catalogo ${catalogTitles[kind]}` : 'Catalogo'}
    >
      <header>
        <h2 hidden={hidden}>Catalogo Componenti</h2>
        <button
          type="button"
          aria-label={hidden ? 'Mostra catalogo' : 'Nascondi catalogo'}
          title={hidden ? 'Mostra catalogo' : 'Nascondi catalogo'}
          aria-expanded={!hidden}
          aria-controls="experiment-catalog"
          onClick={onToggle}
        >
          {hidden ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
        </button>
      </header>
      <div id="experiment-catalog" className="catalog-content" hidden={hidden}>
        {!kind ? (
          <div className="catalog-categories">
            {(Object.keys(catalogTitles) as CatalogKind[]).map((category) => (
              <button
                type="button"
                key={category}
                disabled={targetDisabled && category === 'target'}
                onClick={() => onCategory(category)}
              >
                <CategoryIcon kind={category} />
                <span>
                  <strong>
                    {category === 'transformer'
                      ? 'Trasformazioni'
                      : catalogTitles[category]}
                  </strong>
                  <small>{categoryDescriptions[category]}</small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
        ) : (
          <>
            <button type="button" onClick={() => onCategory(null)}>
              ← Tutte le categorie
            </button>
            <h3>{catalogTitles[kind]}</h3>
            <p>
              Doppio clic o Invio per aggiungere. Spazio e frecce per
              trascinare.
            </p>
            <label>
              Cerca nel catalogo
              <input
                type="search"
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
              />
            </label>
            <div className="catalog-items">
              {matches.map((item) => (
                <CatalogCard
                  key={item.name}
                  kind={kind}
                  item={item}
                  onAdd={onAdd}
                />
              ))}
            </div>
            {!matches.length && <p>Nessun elemento disponibile.</p>}
          </>
        )}
      </div>
    </aside>
  );
}

function CatalogCard({
  kind,
  item,
  onAdd,
}: {
  kind: CatalogKind;
  item: CatalogItem;
  onAdd: (name: string) => void;
}) {
  const activate = useCardActivation(() => onAdd(item.name));
  const { ref } = useDraggable({
    id: `catalog-${kind}-${item.name}`,
    type: kind,
    data: { kind, name: item.name },
  });
  return (
    <article
      ref={ref}
      className="catalog-card"
      role="button"
      aria-label={item.name}
      tabIndex={0}
      {...activate}
    >
      <strong>{item.name}</strong>
      {item.detail && <small>{item.detail}</small>}
    </article>
  );
}

export const categoryDescriptions: Record<CatalogKind, string> = {
  transformer: 'Pulisci e prepara i dati',
  feature: 'Selezione e configurazione delle feature',
  model: 'Modelli di machine learning',
  target: 'Alternative applicate al target originale',
};
export function CategoryIcon({ kind }: { kind: CatalogKind }) {
  const Icon = {
    transformer: Database,
    feature: Layers,
    model: Network,
    target: Target,
  }[kind];
  return <Icon aria-hidden="true" size={28} />;
}
