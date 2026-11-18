import { Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePipelineEditor } from '../hooks/usePipelineEditor';
import { ExperimentIcon } from './ExperimentIcon';
import { useExperimentTooltip } from './ExperimentTooltip';
import { experimentLabel } from './experimentLabels';

export const EXPERIMENT_DRAG_MIME = 'application/x-empiric-experiment';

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
export type PipelineEditor = Pick<
  ReturnType<typeof usePipelineEditor>,
  | 'config'
  | 'change'
  | 'catalog'
  | 'dataset'
  | 'preview'
  | 'available'
  | 'generated'
  | 'schemaStatus'
  | 'busy'
> & { singleModel?: boolean; readOnly?: boolean };
export type CanvasContext = Pick<
  import('../types/empiric').Laboratory,
  'problem' | 'targetVariable'
> &
  Partial<
    Pick<import('../types/empiric').Laboratory, 'cvFolds' | 'partitionCount'>
  >;

export function catalogItems(
  editor: PipelineEditor,
  kind: CatalogKind,
): CatalogItem[] {
  const { catalog, config, preview, dataset } = editor;
  if (kind === 'transformer')
    return (catalog?.transformers || []).filter((t) => t.name !== 'Identity');
  if (kind === 'model') return modelItems(editor);
  if (kind === 'target')
    return editor.singleModel && config.targetTransforms.length
      ? []
      : [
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
  onCategory,
  targetDisabled = false,
}: {
  targetDisabled?: boolean;
  onCategory: (kind: CatalogKind | null) => void;
  kind: CatalogKind | null;
  items: CatalogItem[];
  onAdd: (name: string) => void;
}) {
  const nativeDrag = useRef(false);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && nativeDrag.current) {
        event.preventDefault();
        event.stopPropagation();
        nativeDrag.current = false;
      }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, []);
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
      onDragStart={() => {
        nativeDrag.current = true;
      }}
      onDragEnd={() => {
        nativeDrag.current = false;
      }}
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
            <div className="catalog-items">
              {items.map((item) => (
                <CatalogCard
                  key={`${kind}-${item.name}`}
                  kind={kind}
                  item={item}
                  onAdd={onAdd}
                />
              ))}
              {!items.length && <p>Nessun elemento disponibile.</p>}
            </div>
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
        <Undo2 size={24} />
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
  const label = kind === 'feature' ? item.name : experimentLabel(item.name);
  const tooltip = useExperimentTooltip(
    [label, item.detail, item.disabled ? 'Già presente o non disponibile' : '']
      .filter(Boolean)
      .join(' · '),
  );
  return (
    <>
      <button
        {...tooltip.props}
        type="button"
        className={`catalog-card ${kind === 'feature' ? 'catalog-feature' : ''}`}
        aria-label={label}
        disabled={item.disabled}
        draggable={!item.disabled}
        onDragStart={(event) => {
          event.dataTransfer.setData(
            EXPERIMENT_DRAG_MIME,
            JSON.stringify({ kind, name: item.name }),
          );
          event.dataTransfer.effectAllowed = 'copy';
        }}
        onClick={(event) => {
          event.currentTarget.focus();
          onAdd(item.name);
        }}
      >
        {kind !== 'feature' && <ExperimentIcon name={item.name} />}
        {kind === 'feature' && (
          <span className="catalog-name">{item.name}</span>
        )}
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

function modelItems(editor: PipelineEditor): CatalogItem[] {
  const { catalog, config } = editor;
  return [
    ...Object.keys(catalog?.models || {}).map((name) => ({
      name,
      disabled: editor.singleModel && config.algorithms.length > 0,
    })),
    ...(editor.singleModel
      ? []
      : [
          {
            name: 'Baseline native',
            detail: `${catalog?.baselines?.length || 0} ricette fisse`,
            disabled:
              config.algorithms.some((a) => a.kind === 'baseline') ||
              !catalog?.baselines?.length,
          },
        ]),
  ];
}
