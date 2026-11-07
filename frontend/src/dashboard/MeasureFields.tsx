import { ColumnField, type Column } from './Fields';
import { aggregations, type Aggregation, type Query } from './types';
export interface QueryFieldsProps {
  query: Query;
  columns: Column[];
  configure: (update: Partial<Query>) => void;
}
export function MeasureFields({
  query,
  columns,
  configure,
  maximum = 8,
}: QueryFieldsProps & { maximum?: number }) {
  function update(index: number, value: Partial<Query['measures'][number]>) {
    configure({
      measures: query.measures.map((measure, n) =>
        n === index ? { ...measure, ...value } : measure,
      ),
    });
  }
  return (
    <fieldset>
      <legend>Misure</legend>
      {query.measures.map((measure, index) => (
        <div key={index}>
          <ColumnField
            label={`Misura ${index + 1}`}
            value={measure.column}
            columns={columns}
            onChange={(column) => update(index, { column })}
          />
          <label>
            Aggregazione
            <select
              value={measure.aggregation}
              onChange={(e) =>
                update(index, { aggregation: e.target.value as Aggregation })
              }
            >
              {aggregations.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {query.measures.length > 1 && (
            <button
              onClick={() =>
                configure({
                  measures: query.measures.filter((_, n) => n !== index),
                })
              }
            >
              Rimuovi misura
            </button>
          )}
        </div>
      ))}
      {query.measures.length < maximum && (
        <button
          onClick={() =>
            configure({
              measures: [
                ...query.measures,
                { column: '', aggregation: 'rows' },
              ],
            })
          }
        >
          Aggiungi misura
        </button>
      )}
    </fieldset>
  );
}
export function KpiFields({ query, columns, configure }: QueryFieldsProps) {
  return (
    <>
      <label>
        Obiettivo
        <input
          type="number"
          value={query.target ?? ''}
          onChange={(e) =>
            configure({
              target: e.target.value === '' ? null : Number(e.target.value),
            })
          }
        />
      </label>
      <label>
        Esito positivo
        <select
          value={query.direction}
          onChange={(e) =>
            configure({ direction: e.target.value as 'up' | 'down' })
          }
        >
          <option value="up">Valore maggiore</option>
          <option value="down">Valore minore</option>
        </select>
      </label>
      <ColumnField
        label="Confronto temporale"
        value={query.dateColumn}
        columns={columns.filter((c) => /Date/.test(c.type))}
        onChange={(dateColumn) => configure({ dateColumn })}
      />
      {query.dateColumn &&
        [0, 1].map((index) => (
          <label key={index}>
            {index === 0 ? 'Da (incluso)' : 'A (escluso)'}
            <input
              type="date"
              value={query.interval[index] || ''}
              onChange={(e) => {
                const interval = [...query.interval];
                interval[index] = e.target.value;
                configure({ interval });
              }}
            />
          </label>
        ))}
    </>
  );
}
