import { useDraggable } from '@dnd-kit/react';
import { useCardActivation } from '../hooks/useCardActivation';
import { usePipelineEditor } from '../hooks/usePipelineEditor';

export type CatalogKind = 'transformer' | 'feature' | 'model' | 'target';
export const catalogTitles: Record<CatalogKind, string> = {
  transformer: 'Preprocessing',
  feature: 'Features',
  model: 'Algoritmo',
  target: 'Trasformazione Target',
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
    return (catalog?.targetTransforms || []).map((t) => ({
      name: t.name,
      detail: t.domain,
    }));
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
  query,
  onQueryChange,
}: {
  kind: CatalogKind | null;
  items: CatalogItem[];
  onAdd: (name: string) => void;
  hidden: boolean;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const matches = items.filter((item) =>
    item.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <aside
      id="experiment-catalog"
      hidden={hidden}
      className="canvas-catalog"
      aria-label={kind ? `Catalogo ${catalogTitles[kind]}` : 'Catalogo'}
    >
      <h2>{kind ? catalogTitles[kind] : 'Catalogo'}</h2>
      {!kind ? (
        <p>Usa i pulsanti + per esplorare il catalogo.</p>
      ) : (
        <>
          <p>
            Doppio clic o Invio per aggiungere. Spazio e frecce per trascinare.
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
