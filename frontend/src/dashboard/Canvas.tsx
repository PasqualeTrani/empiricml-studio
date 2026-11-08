import { useLayoutEffect, useRef, useState } from 'react';
import GridLayout, { noCompactor } from 'react-grid-layout';
import { transformStrategy } from 'react-grid-layout/core';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { itemEvents } from './canvasEvents';
import { ContextMenu, type MenuPosition } from './ContextMenu';
import { useCanvasInteraction } from './useCanvasInteraction';
import { fits } from './model';
import { useCatalogDrop } from './useCatalogDrop';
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
  defaultDatasetId,
  editing,
  selectedId,
  results,
  onSelect,
  onChange,
  onItemChange,
  onSelection,
  onDetail,
  onError,
  onDuplicate,
  onRemove,
}: {
  page: Page;
  dashboardId: string;
  defaultDatasetId: string;
  editing: boolean;
  selectedId: string;
  results: Results;
  onSelect: (id: string) => void;
  onChange: (page: Page) => void;
  onItemChange: (item: Item) => void;
  onSelection: (id: string, selections: Selection[]) => void;
  onDetail: (id: string) => void;
  onError: (error: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(page.width);
  const canvas = useRef<HTMLDivElement>(null);
  const gesture = useCanvasInteraction(page, canvas, onChange, onError);
  const [menu, setMenu] = useState<(MenuPosition & { id: string }) | null>(
    null,
  );
  const { drop, handlers } = useCatalogDrop({
    page,
    canvas,
    editing,
    datasetId: defaultDatasetId,
    onChange,
    onSelect,
    onError,
  });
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
        ...(gesture.preview || page).items.map(
          (i) => (i.layout.y + i.layout.h) * 20,
        ),
      )
    : page.height;
  const surfaceHeight = height + (page.scroll && gesture.active ? 200 : 0);
  return (
    <div ref={host} className="dashboard-canvas-viewport">
      <div style={{ width: page.width * scale, height: surfaceHeight * scale }}>
        <div
          ref={canvas}
          className={`dashboard-canvas ${gesture.invalid ? 'dashboard-insertion-invalid' : ''}`}
          onClick={(event) => {
            if (
              editing &&
              !(event.target as HTMLElement).closest('.dashboard-tile')
            )
              onSelect('');
          }}
          {...handlers}
          style={{
            width: page.width,
            height: surfaceHeight,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <GridLayout
            key={`${page.id}:${gesture.epoch}`}
            width={page.width}
            autoSize={false}
            style={{ height: surfaceHeight }}
            gridConfig={{
              cols: 24,
              rowHeight: 20,
              margin: [0, 0],
              containerPadding: [0, 0],
              maxRows: page.scroll ? 11000 : Math.floor(page.height / 20),
            }}
            compactor={{ ...noCompactor, allowOverlap: true }}
            // Retain offset-parent coordinates; the scaled factory uses viewport coordinates.
            positionStrategy={{ ...transformStrategy, scale }}
            dragConfig={{
              enabled: editing,
              handle: '.dashboard-drag',
              bounded: false,
            }}
            resizeConfig={{ enabled: editing, handles: ['se'] }}
            layout={page.items.map((item) => ({
              ...item.layout,
              i: item.id,
              minW: 2,
              minH: 2,
            }))}
            onDragStart={gesture.start}
            onDrag={gesture.propose}
            onDragStop={gesture.stop}
            onResizeStart={gesture.start}
            onResizeStop={gesture.resizeStop}
          >
            {page.items.map((item) => (
              <div
                key={item.id}
                className={`dashboard-tile ${selectedId === item.id && editing ? 'dashboard-tile-selected' : ''}`}
                tabIndex={0}
                aria-label={`Elemento ${item.title}`}
                {...itemEvents({
                  editing,
                  page,
                  item,
                  onSelect,
                  onChange,
                  onError,
                  setMenu,
                })}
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
          {drop && (
            <div
              aria-label="Anteprima inserimento"
              className={`dashboard-drop-preview ${fits(page, drop) ? '' : 'dashboard-insertion-invalid'}`}
              style={{
                left: (drop.layout.x * page.width) / 24,
                top: drop.layout.y * 20,
                width: (drop.layout.w * page.width) / 24,
                height: drop.layout.h * 20,
              }}
            />
          )}
          {menu && (
            <ContextMenu
              position={menu}
              onClose={() => setMenu(null)}
              actions={[
                { label: 'Duplica elemento', run: () => onDuplicate(menu.id) },
                { label: 'Elimina elemento', run: () => onRemove(menu.id) },
              ]}
            />
          )}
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
        {!decorative(item.kind) && item.kind !== 'filter' && (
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
