import { useId } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Column } from '../types/empiric';
import { ColumnPicker } from './ColumnPicker';
import { ExpressionEditor } from './ExpressionEditor';
import { LiteralField } from './LiteralField';
import type { EtlField, EtlNodeSchema, Expression } from './types';

export function OperationFields({
  fields,
  schema,
  values,
  onChange,
}: {
  fields: EtlField[];
  schema?: EtlNodeSchema;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
}) {
  return (
    <>
      {fields.map((field) => (
        <div className="etl-field" key={field.name}>
          <label htmlFor={`etl-field-${field.name}`}>{field.label}</label>
          <Field
            columns={
              schema?.inputs.find(
                (input) =>
                  input.port ===
                  (field.name === 'leftOn'
                    ? 'left'
                    : field.name === 'rightOn'
                      ? 'right'
                      : 'input'),
              )?.columns || []
            }
            field={field}
            value={
              Object.hasOwn(values, field.name)
                ? values[field.name]
                : field.default
            }
            onChange={(value) => onChange({ ...values, [field.name]: value })}
          />
        </div>
      ))}
    </>
  );
}
function Field({
  field,
  columns,
  value,
  onChange,
}: {
  field: EtlField;
  columns: Column[];
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const id = `etl-field-${field.name}`;
  if (field.type === 'expression')
    return (
      <ExpressionEditor
        columns={columns}
        value={value as Expression}
        onChange={onChange}
      />
    );
  if (field.type === 'literal' || field.type === 'literals')
    return <LiteralField value={value} onChange={onChange} />;
  if (field.type === 'column')
    return (
      <ColumnPicker
        id={id}
        label={field.label}
        columns={columns}
        value={String(value ?? '')}
        onChange={onChange}
      />
    );
  if (field.type === 'columns')
    return (
      <OrderedColumns
        columns={columns}
        value={(value || []) as string[]}
        onChange={onChange}
      />
    );
  return (
    <ValueField
      field={field}
      columns={columns}
      value={value}
      onChange={onChange}
    />
  );
}
function ValueField({
  field,
  columns,
  value,
  onChange,
}: {
  field: EtlField;
  columns: Column[];
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const id = `etl-field-${field.name}`;
  if (field.type === 'mapping' || field.type === 'aggregations')
    return (
      <RecordFields
        columns={columns}
        type={field.type}
        value={(value || []) as Record<string, string>[]}
        onChange={onChange}
      />
    );
  if (field.type === 'select')
    return (
      <select
        id={id}
        value={String(value ?? '')}
        onChange={(event) => onChange(event.target.value)}
      >
        {field.options?.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    );
  if (field.type === 'boolean')
    return (
      <input
        id={id}
        type="checkbox"
        checked={!!value}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  return (
    <input
      id={id}
      type={field.type === 'number' ? 'number' : 'text'}
      min={0}
      value={String(value ?? '')}
      onChange={(event) =>
        onChange(
          field.type === 'number'
            ? Number(event.target.value)
            : event.target.value,
        )
      }
    />
  );
}
export function OrderedColumns({
  columns,
  value,
  onChange,
}: {
  columns: Column[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div>
      {value.map((column, index) => (
        <div className="etl-inline" key={index}>
          <ColumnPicker
            label={`Colonna ${index + 1}`}
            columns={columns}
            value={column}
            onChange={(next) =>
              onChange(
                value.map((item, position) =>
                  index === position ? next : item,
                ),
              )
            }
          />
          <button
            type="button"
            aria-label={`Sposta su colonna ${index + 1}`}
            disabled={index === 0}
            onClick={() => {
              const next = [...value];
              [next[index - 1], next[index]] = [next[index], next[index - 1]];
              onChange(next);
            }}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label={`Sposta giù colonna ${index + 1}`}
            disabled={index === value.length - 1}
            onClick={() => {
              const next = [...value];
              [next[index + 1], next[index]] = [next[index], next[index + 1]];
              onChange(next);
            }}
          >
            ↓
          </button>
          <button
            type="button"
            aria-label={`Rimuovi colonna ${index + 1}`}
            title={`Rimuovi colonna ${index + 1}`}
            onClick={() =>
              onChange(value.filter((_, position) => index !== position))
            }
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        aria-label="Aggiungi colonna"
        title="Aggiungi colonna"
        onClick={() => onChange([...value, ''])}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
function RecordFields({
  columns,
  type,
  value,
  onChange,
}: {
  columns: Column[];
  type: string;
  value: Record<string, string>[];
  onChange: (value: Record<string, string>[]) => void;
}) {
  const recordId = useId();
  const recordLabel = type === 'mapping' ? 'rinomina' : 'aggregazione';
  const names =
    type === 'mapping' ? ['from', 'to'] : ['column', 'function', 'alias'];
  const labels: Record<string, string> = {
    from: 'Da',
    to: 'A',
    column: 'Colonna',
    function: 'Funzione',
    alias: 'Nome risultante',
  };
  return (
    <div>
      {value.map((row, index) => (
        <fieldset key={index}>
          {names.map((name) => (
            <div className="etl-record-field" key={name}>
              <label htmlFor={`${recordId}-${index}-${name}`}>
                {labels[name]}
              </label>
              {['from', 'column'].includes(name) ? (
                <ColumnPicker
                  id={`${recordId}-${index}-${name}`}
                  label={labels[name]}
                  columns={columns}
                  value={row[name] || ''}
                  onChange={(next) => change(name, next, index)}
                />
              ) : name === 'function' ? (
                <select
                  id={`${recordId}-${index}-${name}`}
                  value={row[name]}
                  onChange={(event) => change(name, event.target.value, index)}
                >
                  {[
                    'count',
                    'n_unique',
                    'sum',
                    'mean',
                    'median',
                    'min',
                    'max',
                    'std',
                    'first',
                    'last',
                  ].map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              ) : (
                <input
                  id={`${recordId}-${index}-${name}`}
                  value={row[name] || ''}
                  onChange={(event) => change(name, event.target.value, index)}
                />
              )}
            </div>
          ))}
          <button
            type="button"
            aria-label={`Rimuovi ${recordLabel} ${index + 1}`}
            title={`Rimuovi ${recordLabel} ${index + 1}`}
            onClick={() =>
              onChange(value.filter((_, position) => position !== index))
            }
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        aria-label={`Aggiungi ${recordLabel}`}
        title={`Aggiungi ${recordLabel}`}
        onClick={() => onChange([...value, emptyFieldRecord(names)])}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  );
  function change(name: string, entry: string, index: number) {
    onChange(
      value.map((row, position) =>
        position === index ? { ...row, [name]: entry } : row,
      ),
    );
  }
}

function emptyFieldRecord(names: string[]) {
  return Object.fromEntries(
    names.map((name) => [name, name === 'function' ? 'sum' : '']),
  );
}
