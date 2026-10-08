import { FeaturePicker } from './FeaturePicker';
import { FeaturePairs } from './FeaturePairs';
import { useState } from 'react';
import { Parameter } from '../types/empiric';

export function ParameterEditor({
  parameter,
  value,
  onChange,
  columns = [],
  generated = [],
  status,
  target,
}: {
  parameter: Parameter;
  value: unknown;
  onChange: (value: unknown) => void;
  columns?: string[];
  generated?: string[];
  status?: string;
  target?: string;
}) {
  const { name, type } = parameter;
  if (['encoder_col', 'lag_col', 'date_col', 'ts_index'].includes(name))
    return (
      <FeaturePicker
        label={name}
        {...singleColumnSelection(name, value, columns, target)}
        generated={generated}
        status={status}
        limit={1}
        onChange={(values) => onChange(values[0])}
      />
    );

  if (name === 'feature_pairs')
    return (
      <FeaturePairs
        pairs={(value as string[][]) || []}
        available={columns}
        generated={generated}
        status={status}
        onChange={onChange}
      />
    );
  if (name === 'features')
    return (
      <FeaturePicker
        label="Feature del passaggio"
        limit={type.includes('tuple') ? 2 : undefined}
        generated={generated}
        status={status}
        values={(value as string[]) || []}
        available={columns}
        onChange={onChange}
      />
    );
  if (type.includes('bool'))
    return (
      <label>
        {name}
        <select
          value={value === undefined ? '' : String(value)}
          onChange={(e) =>
            onChange(
              e.target.value === '' ? undefined : e.target.value === 'true',
            )
          }
        >
          <option value="">Automatico ({String(parameter.default)})</option>
          <option>true</option>
          <option>false</option>
        </select>
      </label>
    );
  const structured = /list|tuple|dict/.test(type) || type === 'JSON';
  return (
    <ParameterInput
      parameter={parameter}
      value={value}
      structured={structured}
      onChange={onChange}
    />
  );
}

function ParameterInput({
  parameter,
  value,
  structured,
  onChange,
}: {
  parameter: Parameter;
  value: unknown;
  structured: boolean;
  onChange: (value: unknown) => void;
}) {
  const textValue =
    value === undefined
      ? ''
      : structured
        ? JSON.stringify(value)
        : String(value);
  const [text, setText] = useState(textValue);
  const [invalid, setInvalid] = useState(false);
  const [previousValue, setPreviousValue] = useState(textValue);
  if (previousValue !== textValue) {
    setText(textValue);
    setPreviousValue(textValue);
  }
  return (
    <label title={parameter.description}>
      {parameter.name}
      {parameter.required ? ' *' : ''}
      <input
        required={parameter.required}
        aria-label={parameter.name}
        aria-invalid={invalid}
        placeholder={
          parameter.default == null
            ? 'Automatico'
            : JSON.stringify(parameter.default)
        }
        value={text}
        onChange={(e) => {
          const raw = e.target.value;
          e.currentTarget.setCustomValidity('');
          setText(raw);
          if (raw === '') {
            setInvalid(false);
            onChange(undefined);
            return;
          }
          try {
            const parsed = parseParameter(raw, parameter.type, structured);
            setInvalid(false);
            onChange(parsed);
          } catch {
            e.currentTarget.setCustomValidity('Inserisci JSON valido.');
            setInvalid(true);
          }
        }}
      />
      <StringOverride type={parameter.type} value={value} onChange={onChange} />
      {structured && (
        <small>
          JSON: liste, coppie, etichette, numeri o stringhe tra virgolette
        </small>
      )}
      {invalid && <small role="alert">Inserisci JSON valido.</small>}
    </label>
  );
}

export function JsonField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <label>
      {label}
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function parseParameter(text: string, type: string, structured: boolean) {
  if (structured) return JSON.parse(text);
  return /int|float/.test(type) ? Number(text) : text;
}

function StringOverride({
  type,
  value,
  onChange,
}: {
  type: string;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (!type.includes('str') || /list|tuple|dict/.test(type)) return null;
  return (
    <>
      <button type="button" onClick={() => onChange('')}>
        Usa stringa vuota
      </button>
      {value === '' && <small>Stringa vuota impostata esplicitamente</small>}
    </>
  );
}

function singleColumnSelection(
  name: string,
  value: unknown,
  columns: string[],
  target?: string,
) {
  return {
    values: value ? [String(value)] : [],
    available:
      name === 'encoder_col' && target ? [...columns, target] : columns,
  };
}
