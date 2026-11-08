import { ColumnField } from './Fields';
import { filterColumns } from './filterValues';
import type { Definition, Filter, Item, Source } from './types';
export const numeric = (type: string) => /Int|Float|Decimal/.test(type);
export const temporal = (type: string) => /Date|Time/.test(type);
const operators: [Filter['op'], string][] = [
  ['in', 'Uno dei valori'],
  ['contains', 'Contiene'],
  ['range', 'Intervallo'],
  ['missing', 'Mancante'],
  ['present', 'Presente'],
];
export function compatibleOperators(type: string) {
  return operators
    .filter(([op]) => op !== 'range' || numeric(type) || temporal(type))
    .filter(([op]) => op !== 'contains' || /String|Utf8/.test(type));
}
export function FilterConfiguration({
  item,
  definition,
  sources,
  onChange,
}: {
  item: Item;
  definition: Definition;
  sources: Source[];
  onChange: (item: Item) => void;
}) {
  const columns = filterColumns(
    sources.find((s) => s.id === item.datasetId),
    definition.formulas,
  );
  const config = item.filter || { column: '', op: 'in' };
  const type = columns.find((c) => c.name === config.column)?.type || '';
  const choices = compatibleOperators(type);
  return (
    <>
      <ColumnField
        label="Colonna filtro"
        value={config.column}
        columns={columns}
        onChange={(column) => {
          const type = columns.find((c) => c.name === column)?.type || '';
          onChange({
            ...item,
            filter: {
              ...config,
              column,
              op: numeric(type) || temporal(type) ? 'range' : 'in',
            },
          });
        }}
      />
      <label>
        Operatore filtro
        <select
          value={config.op}
          onChange={(event) =>
            onChange({
              ...item,
              filter: { ...config, op: event.target.value as Filter['op'] },
            })
          }
        >
          {!choices.some(([op]) => op === config.op) && (
            <option value={config.op}>{config.op} (non compatibile)</option>
          )}
          {choices.map(([op, label]) => (
            <option key={op} value={op}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {config.op === 'in' && (
        <label>
          Visualizzazione filtro
          <select
            value={config.display || 'dropdown'}
            onChange={(event) =>
              onChange({
                ...item,
                filter: {
                  ...config,
                  display: event.target.value as 'dropdown' | 'buttons',
                },
              })
            }
          >
            <option value="dropdown">Menù a tendina</option>
            <option value="buttons">Pulsanti</option>
          </select>
        </label>
      )}
    </>
  );
}
