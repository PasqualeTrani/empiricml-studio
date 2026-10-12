import { useState } from 'react';
import { useDraggable } from '@dnd-kit/react';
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
  onClose,
}: {
  kind: CatalogKind;
  items: CatalogItem[];
  onAdd: (name: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const matches = items.filter((item) =>
    item.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <aside
      className="canvas-catalog"
      aria-label={`Catalogo ${catalogTitles[kind]}`}
    >
      <header>
        <h2>{catalogTitles[kind]}</h2>
        <button type="button" onClick={onClose} aria-label="Chiudi catalogo">
          ×
        </button>
      </header>
      <label>
        Cerca nel catalogo
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="catalog-items">
        {matches.map((item) => (
          <CatalogCard key={item.name} kind={kind} item={item} onAdd={onAdd} />
        ))}
      </div>
      {!matches.length && <p>Nessun elemento disponibile.</p>}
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
  const { ref, handleRef } = useDraggable({
    id: `catalog-${kind}-${item.name}`,
    type: kind,
    data: { kind, name: item.name },
  });
  return (
    <article
      ref={ref}
      className="catalog-card"
      onDoubleClick={() => onAdd(item.name)}
    >
      <button
        type="button"
        ref={handleRef}
        className="drag-handle"
        aria-label={`Trascina ${item.name}`}
      >
        ⠿
      </button>
      <strong>{item.name}</strong>
      {item.detail && <small>{item.detail}</small>}
      <button type="button" onClick={() => onAdd(item.name)}>
        Aggiungi {item.name}
      </button>
    </article>
  );
}
