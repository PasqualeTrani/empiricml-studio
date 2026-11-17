import { useMemo, useState, type ReactNode } from 'react';
import { ResourceRow, type RowMenu } from './ResourceRow';
import { ResourceMenu, type ResourceAction } from './ResourceMenu';

export interface ResourceColumn<T> {
  label: string;
  value: (item: T) => string | number | null | undefined;
  render?: (item: T) => ReactNode;
}

export function ResourceTable<T extends { id: string }>({
  items,
  columns,
  label,
  onOpen,
  actions,
  presentation,
  loading = false,
}: {
  items: T[];
  columns: ResourceColumn<T>[];
  label: string;
  onOpen?: (item: T) => void;
  actions: (item: T) => ResourceAction[];
  presentation?: (
    item: T,
  ) => import('../hooks/resourceOperations').Presentation;
  loading?: boolean;
}) {
  const [sort, setSort] = useState({ index: 0, descending: false });
  const [menu, setMenu] = useState<RowMenu<T> | null>(null);
  const ordered = useMemo(
    () =>
      [...items].sort((a, b) => {
        const left = columns[sort.index].value(a),
          right = columns[sort.index].value(b);
        const result = compareValues(left, right);
        return (sort.descending ? -result : result) || a.id.localeCompare(b.id);
      }),
    [items, columns, sort],
  );
  const menuItem = menu && items.find((item) => item.id === menu.item.id);
  const menuActions = menuItem
    ? actions(menuItem).map((action) => ({
        ...action,
        disabled:
          action.disabled || presentation?.(menuItem).status === 'loading',
      }))
    : [];
  return (
    <div className="resource-table-scroll">
      <table className="resource-table" aria-label={label}>
        <ResourceHeader columns={columns} sort={sort} onSort={setSort} />
        <tbody>
          {ordered.map((item) => (
            <ResourceRow
              key={item.id}
              item={item}
              columns={columns}
              onOpen={onOpen}
              onMenu={setMenu}
              presentation={presentation?.(item)}
            />
          ))}
        </tbody>
      </table>
      {loading ? (
        <p role="status" className="p-6">
          Caricamento…
        </p>
      ) : (
        !items.length && (
          <p className="p-6">Nessuna risorsa in questa raccolta.</p>
        )
      )}
      {menu && menuItem && menuActions.length > 0 && (
        <ResourceMenu
          actions={menuActions}
          x={menu.x}
          y={menu.y}
          onClose={() => {
            setMenu(null);
            menu.trigger.focus();
          }}
        />
      )}
    </div>
  );
}

export const megabytes = (bytes: number | null | undefined) =>
  bytes == null
    ? '—'
    : (bytes / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 6 });

function compareValues(
  left: string | number | null | undefined,
  right: string | number | null | undefined,
) {
  if (left == null) return right == null ? 0 : 1;
  if (right == null) return -1;
  if (typeof left === 'number' && typeof right === 'number')
    return left - right;
  return String(left).localeCompare(String(right), 'it', {
    numeric: true,
    sensitivity: 'base',
  });
}

function ResourceHeader<T>({
  columns,
  sort,
  onSort,
}: {
  columns: ResourceColumn<T>[];
  sort: { index: number; descending: boolean };
  onSort: (sort: { index: number; descending: boolean }) => void;
}) {
  return (
    <thead>
      <tr>
        {columns.map((column, index) => (
          <th
            key={column.label}
            aria-sort={
              sort.index === index
                ? sort.descending
                  ? 'descending'
                  : 'ascending'
                : 'none'
            }
          >
            <button
              onClick={() =>
                onSort({
                  index,
                  descending: sort.index === index && !sort.descending,
                })
              }
            >
              {column.label}
              {sort.index === index && (
                <span aria-hidden="true"> {sort.descending ? '↓' : '↑'}</span>
              )}
            </button>
          </th>
        ))}
      </tr>
    </thead>
  );
}
