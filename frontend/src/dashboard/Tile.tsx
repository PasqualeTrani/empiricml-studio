import { useMemo } from 'react';
import { legacyPlainText } from './plainText';
import { Chart } from './Chart';
import { FilterItem } from './FilterItem';
import type { Data, Item, Selection } from './types';
const format = (value: unknown, decimals: number) =>
  value == null
    ? '—'
    : typeof value === 'number'
      ? value.toLocaleString('it-IT', { maximumFractionDigits: decimals })
      : String(value);

export function DataTable({
  data,
  decimals = 2,
  onSort,
}: {
  data: Data;
  decimals?: number;
  onSort?: (column: string) => void;
}) {
  return (
    <div className="dashboard-table">
      <table>
        <thead>
          <tr>
            {data.columns?.map((c) => (
              <th key={c}>
                {onSort ? <button onClick={() => onSort(c)}>{c}</button> : c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows?.map((row, i) => (
            <tr key={i}>
              {data.columns?.map((c) => (
                <td key={c}>{format(row[c], decimals)}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {data.totals && (
          <tfoot>
            <tr>
              {data.columns?.map((c) => (
                <td key={c}>
                  {c in data.totals!
                    ? format(data.totals![c], decimals)
                    : 'Totale'}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
interface TileProps {
  item: Item;
  dashboardId: string;
  data?: Data;
  error?: string;
  editing: boolean;
  onChange: (item: Item) => void;
  onSelect: (selection: Selection[]) => void;
}
export function Tile(props: TileProps) {
  if (props.item.kind === 'filter') return <FilterItem item={props.item} />;
  if (['text', 'image', 'separator'].includes(props.item.kind))
    return <Decoration {...props} />;
  if (props.error)
    return (
      <p role="alert" className="dashboard-item-error">
        {props.error}
      </p>
    );
  if (!props.data)
    return (
      <p className="text-slate-400">
        Configura l’elemento per visualizzare i dati.
      </p>
    );
  return <AnalyticalTile {...props} data={props.data} />;
}
function Decoration(props: TileProps) {
  const { item, dashboardId } = props;
  if (item.kind === 'text') return <DashboardText {...props} />;
  if (item.kind === 'separator')
    return <hr style={{ borderColor: item.color }} />;
  return item.assetId ? (
    <img
      className="dashboard-image"
      src={`/api/v1/dashboards/${dashboardId}/images/${item.assetId}`}
      alt={item.title}
    />
  ) : (
    <p>Carica un’immagine dal pannello.</p>
  );
}
function DashboardText({ item, editing, onChange }: TileProps) {
  const text = useMemo(
    () =>
      item.textFormat === 'plain'
        ? item.markdown
        : legacyPlainText(item.markdown),
    [item.markdown, item.textFormat],
  );
  return editing ? (
    <textarea
      className="dashboard-text"
      aria-label={`Testo di ${item.title}`}
      value={text}
      maxLength={50000}
      onChange={(event) =>
        onChange({ ...item, markdown: event.target.value, textFormat: 'plain' })
      }
    />
  ) : (
    <div className="dashboard-text">{text}</div>
  );
}

function AnalyticalTile(props: TileProps & { data: Data }) {
  const { item, data, editing, onSelect } = props;
  if (item.kind === 'kpi') return <Kpi item={item} data={data} />;
  if (['table', 'pivot'].includes(item.kind)) return <TableTile {...props} />;
  return (
    <>
      {data.density && (
        <p className="text-xs text-slate-400">
          Densità · {data.total?.toLocaleString('it-IT')} punti · griglia 100 ×
          100
        </p>
      )}
      <Chart
        item={item}
        data={data}
        interactive={!editing}
        onSelect={onSelect}
      />
    </>
  );
}
function Kpi({ item, data }: { item: Item; data: Data }) {
  return (
    <div className="dashboard-kpi">
      <strong style={{ color: item.color }}>
        {format(data.value, item.decimals)}
      </strong>
      {data.base != null && (
        <p>Confronto: {format(data.base, item.decimals)}</p>
      )}
      <p>
        {data.delta != null
          ? `Δ ${format(data.delta, item.decimals)} · ${format(data.percent, item.decimals)}%`
          : ''}
      </p>
      {data.success != null && (
        <p>{data.success ? '✓ Obiettivo raggiunto' : '↓ Sotto obiettivo'}</p>
      )}
    </div>
  );
}
function TableTile({ item, data, onChange }: TileProps & { data: Data }) {
  const patch = (query: Partial<Item['query']>) =>
    onChange({ ...item, query: { ...item.query, ...query } });
  return (
    <>
      <input
        aria-label={`Cerca in ${item.title}`}
        placeholder="Cerca nelle righe…"
        value={item.query.search}
        onChange={(event) => patch({ search: event.target.value, offset: 0 })}
      />
      <DataTable
        data={data}
        decimals={item.decimals}
        onSort={(sort) =>
          patch({
            sort,
            descending: item.query.sort === sort && !item.query.descending,
            offset: 0,
          })
        }
      />
      <div className="dashboard-pagination">
        <button
          disabled={!item.query.offset}
          onClick={() =>
            patch({ offset: Math.max(0, item.query.offset - 100) })
          }
        >
          Precedenti
        </button>
        <span>{data.total ?? 0} righe</span>
        <button
          disabled={item.query.offset + 100 >= (data.total || 0)}
          onClick={() => patch({ offset: item.query.offset + 100 })}
        >
          Successive
        </button>
      </div>
    </>
  );
}
