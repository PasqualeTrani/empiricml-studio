import { useEffect, useRef } from 'react';
import { api } from '../api';
import { Filters } from './Filters';
import { FilterConfiguration } from './FilterConfiguration';
import { ColumnField, ColumnsField, NumberField, type Column } from './Fields';
import {
  KpiFields,
  MeasureFields,
  type QueryFieldsProps,
} from './MeasureFields';
import {
  catalog,
  decorative,
  type Definition,
  type Item,
  type Kind,
  type Query,
  type Source,
} from './types';
interface Props {
  item: Item;
  definition: Definition;
  sources: Source[];
  dashboardId: string;
  onChange: (item: Item) => void;
  onError: (error: string) => void;
}
function itemColumns(
  item: Item,
  definition: Definition,
  sources: Source[],
): Column[] {
  const source = sources.find((s) => s.id === item.datasetId);
  return [
    ...(source?.columns || []),
    ...definition.formulas
      .filter((f) => f.datasetId === item.datasetId)
      .map((f) => ({
        name: f.name,
        type: f.kind === 'aggregate' ? 'Measure' : 'Float64',
      })),
  ];
}
export function Inspector(props: Props) {
  const { item, onChange } = props;
  const patch = (update: Partial<Item>) => onChange({ ...item, ...update });
  return (
    <aside className="dashboard-inspector" aria-label="Configura elemento">
      <h2>Configura elemento</h2>
      <label>
        Titolo
        <input
          value={item.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <label>
        Tipo
        <select
          value={item.kind}
          onChange={(e) => patch({ kind: e.target.value as Kind })}
        >
          {!catalog.some(([kind]) => kind === item.kind) && (
            <option value={item.kind}>{item.kind} (storico)</option>
          )}
          {catalog.map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {!decorative(item.kind) && <DataFields {...props} />}
      {item.kind === 'image' && <ImageField {...props} />}
      <label>
        Colore
        <input
          type="color"
          value={item.color}
          onChange={(e) => patch({ color: e.target.value })}
        />
      </label>
      <NumberField
        label="Decimali"
        value={item.decimals}
        min={0}
        max={8}
        onChange={(decimals) => patch({ decimals })}
      />
      <p className="text-xs text-slate-400">
        Alt + frecce: sposta. Alt + Maiusc + frecce: ridimensiona.
      </p>
    </aside>
  );
}
function DataFields({ item, definition, sources, onChange }: Props) {
  const columns = itemColumns(item, definition, sources),
    query = item.query;
  const configure = (update: Partial<Query>) =>
    onChange({ ...item, query: { ...query, ...update, offset: 0 } });
  return (
    <>
      <label>
        Dataset
        <select
          value={item.datasetId}
          onChange={(e) => onChange({ ...item, datasetId: e.target.value })}
        >
          <option value="">Seleziona…</option>
          {sources
            .filter((s) => definition.datasetIds.includes(s.id))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </label>
      {item.kind === 'filter' ? (
        <FilterConfiguration
          item={item}
          definition={definition}
          sources={sources}
          onChange={onChange}
        />
      ) : (
        <>
          <ChartFields
            kind={item.kind}
            query={query}
            columns={columns}
            configure={configure}
          />
          <ColumnField
            label="Ordina per"
            value={query.sort}
            columns={[
              ...columns,
              ...query.measures.map((_, index) => ({
                name: `value:${index}`,
                type: 'Float64',
              })),
            ]}
            onChange={(sort) => configure({ sort })}
          />
          <label>
            <input
              type="checkbox"
              checked={query.descending}
              onChange={(e) => configure({ descending: e.target.checked })}
            />
            Ordine decrescente
          </label>
        </>
      )}
      <Filters
        label="Filtri elemento"
        value={item.filters}
        sources={sources.filter((s) => s.id === item.datasetId)}
        formulas={definition.formulas}
        onChange={(filters) => onChange({ ...item, filters })}
      />
    </>
  );
}
function ChartFields({ kind, ...props }: QueryFieldsProps & { kind: Kind }) {
  const { query, columns, configure } = props;
  return (
    <>
      {[
        'bar',
        'line',
        'area',
        'pie',
        'donut',
        'heatmap',
        'pivot',
        'box',
        'histogram',
      ].includes(kind) && (
        <ColumnsField
          label="Dimensioni"
          value={query.dimensions}
          columns={columns}
          onChange={(dimensions) => configure({ dimensions })}
        />
      )}
      {['scatter', 'histogram', 'box'].includes(kind) && (
        <ColumnField
          label="Asse X"
          value={query.x}
          columns={columns}
          onChange={(x) => configure({ x })}
        />
      )}
      {kind === 'scatter' && (
        <ColumnField
          label="Asse Y"
          value={query.y}
          columns={columns}
          onChange={(y) => configure({ y })}
        />
      )}
      {['bar', 'line', 'area', 'scatter'].includes(kind) && (
        <ColumnField
          label="Serie / colore"
          value={query.series}
          columns={columns}
          onChange={(series) => configure({ series })}
        />
      )}
      {['table', 'correlation'].includes(kind) && (
        <ColumnsField
          label="Colonne"
          value={query.columns}
          columns={columns}
          onChange={(columns) => configure({ columns })}
        />
      )}
      {!['scatter', 'histogram', 'box', 'correlation', 'table'].includes(
        kind,
      ) && (
        <MeasureFields
          {...props}
          maximum={['pie', 'donut', 'heatmap', 'kpi'].includes(kind) ? 1 : 8}
        />
      )}
      {kind === 'histogram' && (
        <NumberField
          label="Intervalli"
          value={query.bins}
          min={2}
          max={100}
          onChange={(bins) => configure({ bins })}
        />
      )}
      {kind === 'kpi' && <KpiFields {...props} />}
    </>
  );
}
function ImageField({ item, dashboardId, onChange, onError }: Props) {
  const current = useRef({ item, onChange });
  current.current = { item, onChange };
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <label>
      Immagine PNG / JPEG
      <input
        type="file"
        accept="image/png,image/jpeg"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const body = new FormData();
          body.append('file', file);
          try {
            const asset = await api<{ id: string }>(
              `/dashboards/${dashboardId}/images`,
              { method: 'POST', body },
            );
            if (mounted.current && current.current.item.id === item.id)
              current.current.onChange({
                ...current.current.item,
                assetId: asset.id,
              });
          } catch (error) {
            onError(String(error));
          }
        }}
      />
    </label>
  );
}
