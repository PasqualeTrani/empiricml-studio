import type { Presentation } from '../hooks/resourceOperations';
import { LoaderCircle, AlertCircle } from 'lucide-react';
import type { ResourceColumn } from './ResourceTable';

export interface RowMenu<T> {
  item: T;
  x: number;
  y: number;
  trigger: HTMLElement;
}
export function ResourceRow<T>({
  item,
  columns,
  onOpen,
  onMenu,
  presentation = { status: 'ready' },
}: {
  item: T;
  columns: ResourceColumn<T>[];
  onOpen?: (item: T) => void;
  onMenu: (menu: RowMenu<T>) => void;
  presentation?: Presentation;
}) {
  return (
    <tr
      tabIndex={0}
      aria-label={String(columns[0].value(item) ?? '')}
      onClick={
        onOpen && presentation.status !== 'loading'
          ? (event) => {
              event.currentTarget.focus({ preventScroll: true });
              onOpen(item);
            }
          : undefined
      }
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' && presentation.status !== 'loading') {
          event.preventDefault();
          onOpen?.(item);
        }
        if (
          event.key === 'ContextMenu' ||
          (event.shiftKey && event.key === 'F10')
        ) {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          onMenu({
            item,
            x: rect.left + 24,
            y: rect.bottom,
            trigger: event.currentTarget,
          });
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.currentTarget.focus();
        onMenu({
          item,
          x: event.clientX,
          y: event.clientY,
          trigger: event.currentTarget,
        });
      }}
    >
      <ResourceCells
        item={item}
        columns={columns}
        presentation={presentation}
      />
    </tr>
  );
}

function ResourceCells<T>({
  item,
  columns,
  presentation,
}: {
  item: T;
  columns: ResourceColumn<T>[];
  presentation: Presentation;
}) {
  return (
    <>
      {columns.map((column, index) => (
        <td key={column.label}>
          {index === 0 ? (
            <>
              <span className="resource-row-name">
                {presentation.status === 'loading' && (
                  <span role="status" aria-label="Caricamento">
                    <LoaderCircle
                      className="status-spinner"
                      size={16}
                      aria-hidden="true"
                    />
                  </span>
                )}
                {presentation.status === 'error' && (
                  <AlertCircle size={16} aria-label="Errore" />
                )}
                {column.render ? column.render(item) : column.value(item)}
              </span>
              {presentation.error && <p role="alert">{presentation.error}</p>}
            </>
          ) : presentation.status === 'ready' ? (
            column.render ? (
              column.render(item)
            ) : (
              (column.value(item) ?? '—')
            )
          ) : null}
        </td>
      ))}
    </>
  );
}
