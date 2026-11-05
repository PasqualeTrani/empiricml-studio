import { PivotFields } from './PivotFields';
import type { Column } from '../types/empiric';
import { OrderedColumns } from '../etl/OperationFields';
import { CHART_KINDS, type ChartConfig, type ChartKind } from './chartTypes';

export function ChartFields({
  value,
  onChange,
  columns,
}: {
  value: ChartConfig;
  onChange: (value: ChartConfig) => void;
  columns: Column[];
}) {
  const numeric = columns.filter((column) =>
    /^(U?Int|Float|Decimal)/.test(column.type),
  );
  const patch = (update: Partial<ChartConfig>) =>
    onChange({ ...value, ...update });
  return (
    <div className="chart-fields">
      <label>
        Titolo
        <input
          value={value.title}
          maxLength={240}
          onChange={(event) => patch({ title: event.target.value })}
        />
      </label>
      <label>
        Tipo di grafico
        <select
          value={value.kind}
          onChange={(event) => patch({ kind: event.target.value as ChartKind })}
        >
          {CHART_KINDS.map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {value.kind === 'pivot' ? (
        <PivotFields value={value} onChange={onChange} columns={columns} />
      ) : value.kind === 'table' ? (
        <fieldset>
          <legend>Colonne in ordine</legend>
          <OrderedColumns
            columns={columns}
            value={value.columns}
            onChange={(selected) => patch({ columns: selected })}
          />
        </fieldset>
      ) : (
        <>
          <ColumnSelect
            label={value.kind === 'histogram' ? 'Colonna numerica' : 'Asse X'}
            value={value.x}
            columns={
              value.kind === 'scatter' || value.kind === 'histogram'
                ? numeric
                : columns
            }
            onChange={(x) => patch({ x })}
          />
          {value.kind === 'histogram' ? (
            <label>
              Intervalli
              <input
                type="number"
                min={1}
                max={100}
                value={value.bins}
                onChange={(event) =>
                  patch({ bins: Number(event.target.value) })
                }
              />
            </label>
          ) : (
            <>
              <fieldset>
                <legend>Misure Y</legend>
                <OrderedColumns
                  columns={numeric}
                  value={value.y}
                  onChange={(y) => patch({ y })}
                />
              </fieldset>
              <ColumnSelect
                label="Serie (opzionale)"
                value={value.group}
                columns={columns}
                onChange={(group) => patch({ group })}
              />
            </>
          )}
        </>
      )}
      <p>
        I grafici sono immagini statiche dei dati completi (massimo 100 serie).
        Tabelle e pivot consultano lo snapshot salvato. Il dettaglio contiene
        solo le righe dell’output ETL.
      </p>
    </div>
  );
}
function ColumnSelect({
  label,
  value,
  columns,
  onChange,
}: {
  label: string;
  value: string | null;
  columns: Column[];
  onChange: (value: string | null) => void;
}) {
  return (
    <label>
      {label}
      <select
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">Seleziona…</option>
        {value !== null && !columns.some((column) => column.name === value) && (
          <option value={value}>{value} (non disponibile)</option>
        )}
        {columns.map((column) => (
          <option key={column.name} value={column.name}>
            {column.name}
          </option>
        ))}
      </select>
    </label>
  );
}
