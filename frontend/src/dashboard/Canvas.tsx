import { useLayoutEffect, useRef, useState } from 'react';
import GridLayout, { noCompactor, type Layout } from 'react-grid-layout';
import { transformStrategy } from 'react-grid-layout/core';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { applyLayout, keyboardLayout } from './canvasGeometry';
import { Tile } from './Tile';
import {
  decorative,
  type Item,
  type Page,
  type Results,
  type Selection,
} from './types';

export function Canvas({
  page,
  dashboardId,
  editing,
  selectedId,
  results,
  onSelect,
  onChange,
  onItemChange,
  onSelection,
  onDetail,
}: {
  page: Page;
  dashboardId: string;
  editing: boolean;
  selectedId: string;
  results: Results;
  onSelect: (id: string) => void;
  onChange: (page: Page) => void;
  onItemChange: (item: Item) => void;
  onSelection: (id: string, selections: Selection[]) => void;
  onDetail: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(page.width);
  const [reset, setReset] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver((entries) =>
      setWidth(entries[0].contentRect.width),
    );
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);
  const scale = Math.min(1, Math.max(0.1, width / page.width));
  const height = page.scroll
    ? Math.max(
        page.height,
        ...page.items.map((i) => (i.layout.y + i.layout.h) * 20),
      )
    : page.height;
  function commit(layout: Layout) {
    const next = applyLayout(page, layout);
    if (next) onChange(next);
    else setReset((n) => n + 1);
  }
  return (
    <div ref={host} className="dashboard-canvas-viewport">
      <div style={{ width: page.width * scale, height: height * scale }}>
        <div
          className="dashboard-canvas"
          style={{
            width: page.width,
            height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <GridLayout
            key={`${page.id}:${reset}`}
            width={page.width}
            autoSize={false}
            style={{ height }}
            gridConfig={{
              cols: 24,
              rowHeight: 20,
              margin: [0, 0],
              containerPadding: [0, 0],
              maxRows: page.scroll ? 11000 : Math.floor(page.height / 20),
            }}
            compactor={{ ...noCompactor, preventCollision: true }}
            // Retain offset-parent coordinates; the scaled factory uses viewport coordinates.
            positionStrategy={{ ...transformStrategy, scale }}
            dragConfig={{
              enabled: editing,
              handle: '.dashboard-drag',
              bounded: !page.scroll,
            }}
            resizeConfig={{ enabled: editing, handles: ['se'] }}
            layout={page.items.map((item) => ({
              ...item.layout,
              i: item.id,
              minW: 2,
              minH: 2,
            }))}
            onDragStop={commit}
            onResizeStop={commit}
          >
            {page.items.map((item) => (
              <div
                key={item.id}
                className={`dashboard-tile ${selectedId === item.id && editing ? 'dashboard-tile-selected' : ''}`}
                tabIndex={0}
                aria-label={`Elemento ${item.title}`}
                onFocus={() => editing && onSelect(item.id)}
                onClick={() => editing && onSelect(item.id)}
                onKeyDown={(event) =>
                  keyboardLayout(event, { editing, page, item, onItemChange })
                }
              >
                <TileContent
                  item={item}
                  dashboardId={dashboardId}
                  result={results[item.id]}
                  editing={editing}
                  onChange={onItemChange}
                  onSelection={onSelection}
                  onDetail={onDetail}
                />
              </div>
            ))}
          </GridLayout>
        </div>
      </div>
    </div>
  );
}

function TileContent({
  item,
  dashboardId,
  result,
  editing,
  onChange,
  onSelection,
  onDetail,
}: {
  item: Item;
  dashboardId: string;
  result?: Results[string];
  editing: boolean;
  onChange: (item: Item) => void;
  onSelection: (id: string, selection: Selection[]) => void;
  onDetail: (id: string) => void;
}) {
  return (
    <>
      {' '}
      <header className="dashboard-drag">
        <span>{item.title}</span>
        {!decorative(item.kind) && (
          <button
            type="button"
            aria-label={`Righe di ${item.title}`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDetail(item.id);
            }}
          >
            Righe
          </button>
        )}
      </header>
      <div className="dashboard-tile-content">
        <Tile
          item={item}
          dashboardId={dashboardId}
          data={result?.data}
          error={result?.error}
          editing={editing}
          onChange={onChange}
          onSelect={(selection) => onSelection(item.id, selection)}
        />
      </div>
    </>
  );
}
