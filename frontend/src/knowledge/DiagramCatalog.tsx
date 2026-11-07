import type { ReactNode } from 'react';
import { Hand, Lock, MousePointer, ImagePlus } from 'lucide-react';
import {
  COLORS,
  COLOR_NAMES,
  type Color,
  type Connection,
  type ConnectionKind,
  type Definition,
  type Endpoint,
  type Shape,
  type ShapeKind,
} from './types';
import {
  attachable,
  CATALOG,
  endpointPosition,
  PORTS,
  textCapable,
} from './geometry';

export type DiagramTool = 'select' | 'hand' | 'lock';

const ELEMENT_ICONS: Record<ShapeKind | ConnectionKind, ReactNode> = {
  image: <path d="M2 16l5-7 5 3 6-10" />,
  text: <path d="M4 5V3h12v2M10 3v14M7 17h6" />,
  circle: <circle cx="10" cy="10" r="7" />,
  rectangle: <rect x="3" y="4" width="14" height="12" rx="2" />,
  diamond: <polygon points="10,2 18,10 10,18 2,10" />,
  arrow: <path d="M3 10h13M12 6l4 4-4 4" />,
  'curved-arrow': <path d="M3 14c3-7 9-7 13-2M13 8l3 4-4 2" />,
  line: <path d="M3 15L17 5" />,
  'curved-line': <path d="M3 15c3-9 11-9 14-2" />,
  bracket: <path d="M13 3H7v14h6" />,
  brace: <path d="M13 3c-3 0-3 2-3 4s0 3-3 3c3 0 3 1 3 3s0 4 3 4" />,
};

const TEXT_STYLES = [
  ['bold', 'Grassetto', 'B', 'font-bold'],
  ['italic', 'Corsivo', 'I', 'italic'],
  ['strikethrough', 'Barrato', 'S', 'line-through'],
] as const;

function ElementSymbol({ kind }: { kind: ShapeKind | ConnectionKind }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ELEMENT_ICONS[kind]}
    </svg>
  );
}

function ShapeInspector({
  selected,
  updateShape,
}: {
  selected: Shape;
  updateShape: (id: string, update: Partial<Shape>) => void;
}) {
  return (
    <>
      {textCapable(selected) && (
        <>
          <h2>Stile carattere</h2>
          <div className="diagram-font-styles">
            {TEXT_STYLES.map(([field, label, symbol, className]) => (
              <button
                key={field}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={!!selected[field]}
                className={className}
                onClick={() =>
                  updateShape(selected.id, { [field]: !selected[field] })
                }
              >
                {symbol}
              </button>
            ))}
          </div>
        </>
      )}
      <h2>Dimensioni</h2>
      <div className="diagram-dimensions">
        {(['width', 'height'] as const).map((dimension) => (
          <label key={dimension}>
            {dimension === 'width' ? 'Larghezza' : 'Altezza'}
            <input
              type="number"
              min={40}
              value={Math.round(selected[dimension])}
              onChange={(event) => {
                const size = Number(event.target.value);
                if (!Number.isFinite(size) || size < 40) return;
                updateShape(
                  selected.id,
                  resizedDimensions(selected, dimension, size),
                );
              }}
            />
          </label>
        ))}
      </div>
      {['bracket', 'brace'].includes(selected.kind) && (
        <button
          type="button"
          className="diagram-rotate-button"
          onClick={() =>
            updateShape(selected.id, {
              orientation: ((selected.orientation + 90) %
                360) as Shape['orientation'],
            })
          }
        >
          Ruota 90°
        </button>
      )}
    </>
  );
}

function resizedDimensions(
  shape: Shape,
  dimension: 'width' | 'height',
  size: number,
) {
  if (shape.kind === 'circle') return { width: size, height: size };
  if (shape.kind === 'image')
    return {
      width: (shape.width * size) / shape[dimension],
      height: (shape.height * size) / shape[dimension],
    };
  return { [dimension]: size };
}

function ConnectionInspector({
  selected,
  definition,
  updateConnection,
}: {
  selected: Connection;
  definition: Definition;
  updateConnection: (id: string, update: Partial<Connection>) => void;
}) {
  return (
    <>
      <h2>Estremità</h2>
      {(['start', 'end'] as const).map((part) => (
        <label key={part}>
          {part === 'start' ? 'Inizio' : 'Fine'}
          <select
            aria-label={`Aggancio ${part === 'start' ? 'inizio' : 'fine'}`}
            value={
              'shapeId' in selected[part] ? JSON.stringify(selected[part]) : ''
            }
            onChange={(event) => {
              const endpoint: Endpoint = event.target.value
                ? JSON.parse(event.target.value)
                : endpointPosition(selected[part], definition.shapes);
              updateConnection(selected.id, { [part]: endpoint });
            }}
          >
            <option value="">Libera</option>
            {definition.shapes.filter(attachable).flatMap((shape, index) =>
              PORTS.map((port) => (
                <option
                  key={`${shape.id}-${port}`}
                  value={JSON.stringify({ shapeId: shape.id, port })}
                >
                  {shape.text || `Forma ${index + 1}`} ·{' '}
                  {
                    {
                      top: 'alto',
                      right: 'destra',
                      bottom: 'basso',
                      left: 'sinistra',
                    }[port]
                  }
                </option>
              )),
            )}
          </select>
        </label>
      ))}
    </>
  );
}

export function DiagramCatalog({
  color,
  setColor,
  locked,
  setLocked,
  tool,
  setTool,
  add,
  selected,
  definition,
  updateShape,
  updateConnection,
  addImage,
  inspector,
  label = 'Elementi Schema',
}: {
  addImage?: () => void;
  inspector?: ReactNode;
  label?: string;
  color: Color;
  setColor: (color: Color) => void;
  locked: boolean;
  setLocked: (locked: boolean) => void;
  tool: DiagramTool;
  setTool: (tool: DiagramTool) => void;
  add: (kind: (typeof CATALOG)[number]['kind']) => void;
  selected?: Shape | Connection;
  definition: Definition;
  updateShape: (id: string, update: Partial<Shape>) => void;
  updateConnection: (id: string, update: Partial<Connection>) => void;
}) {
  return (
    <aside className="diagram-toolbar nodrag nopan nowheel" aria-label={label}>
      <div className="diagram-toolbar-bar">
        <button
          type="button"
          className="diagram-tool-button"
          aria-label="Blocca modifiche"
          title="Blocca modifiche"
          aria-pressed={locked}
          onClick={() => setLocked(true)}
        >
          <Lock size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="diagram-tool-button"
          aria-label="Mano"
          title="Mano"
          aria-pressed={!locked && tool === 'hand'}
          onClick={() => setTool('hand')}
        >
          <Hand size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="diagram-tool-button"
          aria-label="Seleziona"
          title="Seleziona"
          aria-pressed={!locked && tool === 'select'}
          onClick={() => setTool('select')}
        >
          <MousePointer size={16} aria-hidden="true" />
        </button>
        <span className="diagram-toolbar-divider" aria-hidden="true" />
        {addImage && (
          <button
            type="button"
            className="diagram-element-button"
            aria-label="Inserisci immagine"
            title="Inserisci immagine"
            disabled={tool !== 'select'}
            onClick={addImage}
          >
            <ImagePlus size={18} />
          </button>
        )}
        {CATALOG.map((item) => (
          <button
            key={item.kind}
            type="button"
            className="diagram-element-button"
            aria-label={item.label}
            title={item.label}
            disabled={tool !== 'select'}
            draggable={tool === 'select'}
            onDragStart={(event) => {
              event.dataTransfer.setData(
                'application/knowledge-element',
                item.kind,
              );
              event.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => add(item.kind)}
          >
            <ElementSymbol kind={item.kind} />
          </button>
        ))}
      </div>
      {selected && !locked && tool === 'select' && (
        <div
          role="region"
          aria-label="Menu elemento"
          className="diagram-inspector"
        >
          {inspector}
          <h2>Colore</h2>
          <div className="diagram-colors">
            {COLORS.map((value, index) => (
              <button
                key={value}
                type="button"
                aria-label={COLOR_NAMES[index]}
                aria-pressed={(selected.color || color) === value}
                style={{ backgroundColor: value }}
                onClick={() => setColor(value)}
              />
            ))}
          </div>
          {'orientation' in selected ? (
            <ShapeInspector selected={selected} updateShape={updateShape} />
          ) : (
            <ConnectionInspector
              selected={selected}
              definition={definition}
              updateConnection={updateConnection}
            />
          )}
        </div>
      )}
    </aside>
  );
}
