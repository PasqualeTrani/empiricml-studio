import { OrderedColumns } from '../etl/OperationFields';
import type { Column } from '../types/empiric';
import type { ChartConfig, PivotMeasure } from './chartTypes';

export function PivotFields({
  value,
  onChange,
  columns,
}: {
  value: ChartConfig;
  onChange: (value: ChartConfig) => void;
  columns: Column[];
}) {
  const measures = value.measures || [];
  const patch = (index: number, update: Partial<PivotMeasure>) =>
    onChange({
      ...value,
      measures: measures.map((measure, i) =>
        i === index ? { ...measure, ...update } : measure,
      ),
    });
  return (
    <>
      <fieldset>
        <legend>Dimensioni di riga</legend>
        <OrderedColumns
          columns={columns}
          value={value.rowDimensions || []}
          onChange={(rowDimensions) => onChange({ ...value, rowDimensions })}
        />
      </fieldset>
      <fieldset>
        <legend>Dimensioni di colonna</legend>
        <OrderedColumns
          columns={columns}
          value={value.columnDimensions || []}
          onChange={(columnDimensions) =>
            onChange({ ...value, columnDimensions })
          }
        />
      </fieldset>
      <fieldset>
        <legend>Misure pivot</legend>
        {measures.map((measure, index) => (
          <div key={index} className="pivot-measure">
            <label>
              Aggregazione {index + 1}
              <select
                value={measure.aggregate}
                onChange={(event) =>
                  patch(index, {
                    aggregate: event.target.value as PivotMeasure['aggregate'],
                  })
                }
              >
                <option value="count">Conteggio righe</option>
                <option value="sum">Somma</option>
                <option value="mean">Media</option>
                <option value="min">Minimo</option>
                <option value="max">Massimo</option>
              </select>
            </label>
            {measure.aggregate !== 'count' && (
              <label>
                Misura {index + 1}
                <select
                  value={measure.column || ''}
                  onChange={(event) =>
                    patch(index, { column: event.target.value || null })
                  }
                >
                  <option value="">Seleziona…</option>
                  {columns
                    .filter((column) =>
                      /^(U?Int|Float|Decimal)/.test(column.type),
                    )
                    .map((column) => (
                      <option key={column.name} value={column.name}>
                        {column.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <button
              type="button"
              aria-label={`Rimuovi misura ${index + 1}`}
              onClick={() =>
                onChange({
                  ...value,
                  measures: measures.filter((_, i) => i !== index),
                })
              }
            >
              Rimuovi
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            onChange({
              ...value,
              measures: [...measures, { column: null, aggregate: 'count' }],
            })
          }
        >
          Aggiungi misura
        </button>
      </fieldset>
    </>
  );
}
