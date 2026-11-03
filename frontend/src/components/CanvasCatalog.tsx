import { ArrowLeft, Ellipsis } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDraggable, useDragDropMonitor } from '@dnd-kit/react';
import { usePipelineEditor } from '../hooks/usePipelineEditor';
import { ExperimentIcon } from './ExperimentIcon';
import { useExperimentTooltip } from './ExperimentTooltip';
import { useCatalogScroll } from '../hooks/useCatalogScroll';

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
  disabled?: boolean;
}
export type PipelineEditor = ReturnType<typeof usePipelineEditor>;

export function catalogItems(
  editor: PipelineEditor,
  kind: CatalogKind,
): CatalogItem[] {
  const { catalog, config, preview, dataset } = editor;
  if (kind === 'transformer')
    return (catalog?.transformers || []).filter((t) => t.name !== 'Identity');
  if (kind === 'model')
    return [
      ...Object.keys(catalog?.models || {}).map((name) => ({ name })),
      {
        name: 'Baseline native',
        detail: `${catalog?.baselines?.length || 0} ricette fisse`,
        disabled:
          config.algorithms.some((a) => a.kind === 'baseline') ||
          !catalog?.baselines?.length,
      },
    ];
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
  query,
  onQueryChange,
  onCategory,
  targetDisabled = false,
  dialogOpen = false,
}: {
  targetDisabled?: boolean;
  dialogOpen?: boolean;
  onCategory: (kind: CatalogKind | null) => void;
  kind: CatalogKind | null;
  items: CatalogItem[];
  onAdd: (name: string) => void;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const matches = items.filter((item) =>
    item.name.toLowerCase().includes(query.toLowerCase()),
  );
  const scroll = useCatalogScroll(
    `${kind}:${query}`,
    dialogOpen,
    matches.length,
  );
  const [returnFocus, setReturnFocus] = useState<CatalogKind | null>(null);
  const categories = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!kind && returnFocus)
      categories.current
        ?.querySelector<HTMLButtonElement>(`[data-category="${returnFocus}"]`)
        ?.focus();
  }, [kind, returnFocus]);
  return (
    <aside
      className="canvas-catalog"
      aria-label={kind ? `Catalogo ${catalogTitles[kind]}` : 'Catalogo'}
    >
      <div className="catalog-content">
        {!kind ? (
          <div className="catalog-categories" ref={categories}>
            {(Object.keys(catalogTitles) as CatalogKind[]).map((category) => (
              <button
                type="button"
                key={category}
                data-category={category}
                disabled={targetDisabled && category === 'target'}
                onClick={() => onCategory(category)}
                aria-label={catalogTitles[category]}
              >
                <CategoryIcon kind={category} />
                <span>{catalogTitles[category]}</span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <label className="catalog-search">
              <span>{catalogTitles[kind]}</span>
              <input
                autoFocus
                type="search"
                aria-label="Cerca nel catalogo"
                placeholder="Cerca…"
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="catalog-scroll"
              aria-label="Elementi precedenti"
              disabled={!scroll.before}
              onClick={() => scroll.step(-1)}
              onPointerEnter={() => scroll.start(-1)}
              onPointerLeave={scroll.stop}
              onBlur={scroll.stop}
            >
              <Ellipsis size={24} />
            </button>
            <div
              className="catalog-items"
              ref={scroll.ref}
              onScroll={scroll.measure}
            >
              {matches.map((item) => (
                <CatalogCard
                  key={`${kind}-${item.name}`}
                  kind={kind}
                  item={item}
                  onAdd={onAdd}
                />
              ))}
              {!matches.length && <p>Nessun elemento disponibile.</p>}
            </div>
            <button
              type="button"
              className="catalog-scroll"
              aria-label="Elementi successivi"
              disabled={!scroll.after}
              onClick={() => scroll.step(1)}
              onPointerEnter={() => scroll.start(1)}
              onPointerLeave={scroll.stop}
              onBlur={scroll.stop}
            >
              <Ellipsis size={24} />
            </button>
          </>
        )}
      </div>
      <button
        type="button"
        className="catalog-back"
        aria-label="Tutte le categorie"
        title="Tutte le categorie"
        disabled={!kind}
        onClick={() => {
          setReturnFocus(kind);
          onCategory(null);
        }}
      >
        <ArrowLeft size={24} />
      </button>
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
  const dragged = useRef(false);
  const tooltip = useExperimentTooltip(
    [item.name, item.detail].filter(Boolean).join(' · '),
  );
  const { ref } = useDraggable({
    id: `catalog-${kind}-${item.name}`,
    type: 'catalog',
    disabled: item.disabled,
    data: { kind, name: item.name, catalog: true },
  });
  useDragDropMonitor({
    onDragStart: () => {
      dragged.current = true;
    },
  });
  const activate = () => {
    if (!dragged.current && !item.disabled) onAdd(item.name);
  };
  return (
    <>
      <button
        ref={ref}
        {...tooltip.props}
        type="button"
        className={`catalog-card ${kind === 'feature' ? 'catalog-feature' : ''}`}
        aria-label={item.name}
        disabled={item.disabled}
        onPointerDown={() => {
          dragged.current = false;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (!event.repeat) {
              dragged.current = false;
              activate();
            }
          }
        }}
        onClick={(event) => {
          event.currentTarget.focus();
          activate();
        }}
      >
        {kind !== 'feature' && <ExperimentIcon name={item.name} />}
        <span className="catalog-name">
          {item.name}
          {item.disabled && <small>Già presente o non disponibile</small>}
        </span>
      </button>
      {tooltip.tooltip}
    </>
  );
}

export function CategoryIcon({ kind }: { kind: CatalogKind }) {
  return (
    <ExperimentIcon
      name={
        {
          transformer: 'CategoryTransformer',
          feature: 'CategoryFeature',
          model: 'CategoryModel',
          target: 'CategoryTarget',
        }[kind]
      }
    />
  );
}
