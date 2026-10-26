import { useState } from 'react';
import {
  COLORS,
  COLOR_NAMES,
  type Color,
  type Connection,
  type Definition,
  type Endpoint,
  type Shape,
} from './types';
import { attachable, CATALOG, endpointPosition, PORTS } from './geometry';

export function DiagramCatalog({
  color,
  setColor,
  add,
  selected,
  definition,
  updateShape,
  updateConnection,
}: {
  color: Color;
  setColor: (color: Color) => void;
  add: (kind: (typeof CATALOG)[number]['kind']) => void;
  selected?: Shape | Connection;
  definition: Definition;
  updateShape: (id: string, update: Partial<Shape>) => void;
  updateConnection: (id: string, update: Partial<Connection>) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <aside
      className={`diagram-catalog nodrag nopan nowheel ${open ? '' : 'collapsed'}`}
      aria-label="Elementi schema"
    >
      <button
        className="catalog-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Chiudi menu →' : '← Elementi'}
      </button>
      {open && (
        <div className="diagram-catalog-content">
          <h2>Elementi</h2>
          {CATALOG.map((item) => (
            <button
              key={item.kind}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(
                  'application/knowledge-element',
                  item.kind,
                );
                event.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => add(item.kind)}
            >
              {item.label}
            </button>
          ))}
          <h2>Colore</h2>
          <div className="diagram-colors">
            {COLORS.map((value, index) => (
              <button
                key={value}
                aria-label={COLOR_NAMES[index]}
                aria-pressed={(selected?.color || color) === value}
                style={{ backgroundColor: value }}
                onClick={() => setColor(value)}
              />
            ))}
          </div>
          {selected && 'orientation' in selected && (
            <>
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
                          selected.kind === 'circle'
                            ? { width: size, height: size }
                            : { [dimension]: size },
                        );
                      }}
                    />
                  </label>
                ))}
              </div>
              {['bracket', 'brace'].includes(selected.kind) && (
                <button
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
          )}
          {selected && 'start' in selected && (
            <>
              <h2>Estremità</h2>
              {(['start', 'end'] as const).map((part) => (
                <label key={part}>
                  {part === 'start' ? 'Inizio' : 'Fine'}
                  <select
                    aria-label={`Aggancio ${part === 'start' ? 'inizio' : 'fine'}`}
                    value={
                      'shapeId' in selected[part]
                        ? JSON.stringify(selected[part])
                        : ''
                    }
                    onChange={(event) => {
                      const endpoint: Endpoint = event.target.value
                        ? JSON.parse(event.target.value)
                        : endpointPosition(selected[part], definition.shapes);
                      updateConnection(selected.id, { [part]: endpoint });
                    }}
                  >
                    <option value="">Libera</option>
                    {definition.shapes
                      .filter(attachable)
                      .flatMap((shape, index) =>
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
          )}
          <p>
            Trascina o clicca per inserire. Doppio click o Invio per il testo.
            Canc elimina la selezione. Trascina le estremità vicino ai punti
            delle forme per agganciarle.
          </p>
        </div>
      )}
    </aside>
  );
}
