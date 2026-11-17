import type { ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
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
  trailing,
}: {
  item: T;
  columns: ResourceColumn<T>[];
  onOpen?: (item: T) => void;
  onMenu: (menu: RowMenu<T>) => void;
  trailing?: (item: T) => ReactNode;
}) {
  return (
    <tr
      tabIndex={0}
      aria-label={String(columns[0].value(item) ?? '')}
      onClick={
        onOpen
          ? (event) => {
              event.currentTarget.focus({ preventScroll: true });
              onOpen(item);
            }
          : undefined
      }
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter') {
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
      {columns.map((column) => (
        <td key={column.label}>
          {column.render ? column.render(item) : (column.value(item) ?? '—')}
        </td>
      ))}
      <td
        className="resource-row-actions"
        onClick={(event) => event.stopPropagation()}
      >
        {trailing?.(item)}
        <button
          aria-label={`Azioni ${columns[0].value(item)}`}
          aria-haspopup="menu"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onMenu({
              item,
              x: rect.right,
              y: rect.bottom,
              trigger: event.currentTarget,
            });
          }}
        >
          <MoreHorizontal size={18} />
        </button>
      </td>
    </tr>
  );
}
