import { ColumnPicker } from './ColumnPicker';
import type { Column } from '../types/empiric';
import { LiteralField } from './LiteralField';
import type { Expression } from './types';

const operations: Record<string, [string, number]> = {
  add: ['Somma', 2],
  subtract: ['Sottrazione', 2],
  multiply: ['Moltiplicazione', 2],
  divide: ['Divisione', 2],
  modulo: ['Resto', 2],
  power: ['Potenza', 2],
  round: ['Arrotonda', 2],
  eq: ['Uguale', 2],
  ne: ['Diverso', 2],
  gt: ['Maggiore', 2],
  ge: ['Maggiore o uguale', 2],
  lt: ['Minore', 2],
  le: ['Minore o uguale', 2],
  and: ['AND', 2],
  or: ['OR', 2],
  not: ['NOT', 1],
  is_null: ['È null', 1],
  between: ['Intervallo', 3],
  in: ['In lista', 2],
  when: ['Se / allora / altrimenti', 3],
  coalesce: ['Primo valore non nullo', 2],
};
export function ExpressionEditor({
  columns,
  value,
  onChange,
}: {
  columns: Column[];
  value: Expression;
  onChange: (value: Expression) => void;
}) {
  const kind =
    'column' in value ? 'column' : 'literal' in value ? 'literal' : value.op;
  return (
    <div className="etl-expression">
      <select
        aria-label="Operazione espressione"
        value={kind}
        onChange={(event) => {
          const op = event.target.value;
          if (op === 'column') onChange({ column: '' });
          else if (op === 'literal') onChange({ literal: '' });
          else
            onChange({
              op,
              args: Array.from({ length: operations[op][1] }, () => ({
                literal: 0,
              })),
            });
        }}
      >
        <option value="column">Colonna</option>
        <option value="literal">Valore</option>
        {Object.entries(operations).map(([op, [label]]) => (
          <option key={op} value={op}>
            {label}
          </option>
        ))}
      </select>
      {'column' in value && (
        <ColumnPicker
          columns={columns}
          label="Colonna espressione"
          value={value.column}
          onChange={(column) => onChange({ column })}
        />
      )}
      {'literal' in value && (
        <LiteralField
          value={value.literal}
          onChange={(literal) => onChange({ literal })}
        />
      )}
      {'args' in value &&
        value.args.map((arg, index) => (
          <ExpressionEditor
            columns={columns}
            key={index}
            value={arg}
            onChange={(next) =>
              onChange({
                ...value,
                args: value.args.map((item, position) =>
                  position === index ? next : item,
                ),
              })
            }
          />
        ))}
    </div>
  );
}
