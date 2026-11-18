import { useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { Parameter } from '../types/empiric';

export function AlgorithmParameter({
  parameter: p,
  fixed,
  candidates,
  onChange,
  fixedOnly = false,
}: {
  fixedOnly?: boolean;
  parameter: Parameter;
  fixed: Record<string, unknown>;
  candidates?: unknown[];
  onChange: (mode: string, value?: unknown) => void;
}) {
  const mode = candidates
    ? 'list'
    : Object.hasOwn(fixed, p.name)
      ? 'fixed'
      : 'default';
  if (p.editable === false)
    return (
      <fieldset className="algorithm-parameter locked-parameter">
        <legend>
          <Lock size={12} aria-hidden="true" /> {p.name}
        </legend>
        <label>
          {p.name}
          <input
            disabled
            value={JSON.stringify(p.default) ?? 'Automatico'}
            title={p.reason || 'Controlled by the application'}
          />
        </label>
      </fieldset>
    );
  return (
    <fieldset className="algorithm-parameter">
      <legend>{p.name}</legend>
      <label>
        Modalità {p.name}
        <select
          aria-label={`Modalità ${p.name}`}
          value={mode}
          onChange={(e) =>
            onChange(
              e.target.value,
              e.target.value === 'list' ? [p.default] : p.default,
            )
          }
        >
          <option value="default">Default</option>
          <option value="fixed">Valore fisso</option>
          {!fixedOnly && <option value="list">Lista di valori</option>}
        </select>
      </label>
      {mode === 'default' && (
        <small>Default: {JSON.stringify(p.default)}</small>
      )}
      {mode === 'fixed' && (
        <ParameterValue
          key="fixed"
          parameter={p}
          label={p.name}
          value={fixed[p.name]}
          onChange={(value) => onChange('fixed', value)}
        />
      )}
      {candidates && (
        <CandidateList
          parameter={p}
          values={candidates}
          onChange={(values) => onChange('list', values)}
        />
      )}
    </fieldset>
  );
}

function CandidateList({
  parameter,
  values,
  onChange,
}: {
  parameter: Parameter;
  values: unknown[];
  onChange: (values: unknown[]) => void;
}) {
  const ids = useRef(values.map(() => crypto.randomUUID()));
  return (
    <div className="parameter-candidates">
      {values.map((value, index) => (
        <div key={ids.current[index]}>
          <ParameterValue
            parameter={parameter}
            label={`${parameter.name} candidato ${index + 1}`}
            value={value}
            onChange={(next) =>
              onChange(values.map((v, i) => (i === index ? next : v)))
            }
          />
          <button
            type="button"
            aria-label={`Rimuovi ${parameter.name} candidato ${index + 1}`}
            onClick={() => {
              ids.current.splice(index, 1);
              onChange(values.filter((_, i) => i !== index));
            }}
          >
            Rimuovi
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => {
          ids.current.push(crypto.randomUUID());
          onChange([...values, undefined]);
        }}
      >
        Aggiungi candidato {parameter.name}
      </button>
    </div>
  );
}

export function parseCandidate(text: string, type: string): unknown {
  const structured = /list|tuple|dict|JSON/.test(type);
  if (!structured && type.includes('str') && !text.startsWith('"')) {
    if (text === 'null') return null;
    if (!/int|float|bool/.test(type)) return text;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  const parsed = JSON.parse(text);
  if (typeof parsed === 'number' && !Number.isFinite(parsed))
    throw new Error('Expected finite number');
  if (type === 'int' && !Number.isInteger(parsed))
    throw new Error('Expected integer');
  if (type === 'float' && typeof parsed !== 'number')
    throw new Error('Expected number');
  if (type === 'bool' && typeof parsed !== 'boolean')
    throw new Error('Expected boolean');
  return parsed;
}

function ParameterValue({
  parameter,
  label,
  value,
  onChange,
}: {
  parameter: Parameter;
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const encoded = value === undefined ? '' : JSON.stringify(value);
  const [text, setText] = useState(encoded);
  const [previous, setPrevious] = useState(encoded);
  const [invalid, setInvalid] = useState(false);
  if (previous !== encoded) {
    setPrevious(encoded);
    setText(encoded);
  }
  return (
    <label>
      {label}
      <input
        aria-label={label}
        value={text}
        aria-invalid={invalid}
        required={!parameter.type.includes('str')}
        placeholder={
          /list|tuple|dict|JSON/.test(parameter.type)
            ? 'JSON: [64, 32]'
            : parameter.type
        }
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          try {
            const parsed = parseCandidate(raw, parameter.type);
            setInvalid(false);
            setPrevious(JSON.stringify(parsed));
            event.currentTarget.setCustomValidity('');
            onChange(parsed);
          } catch {
            setInvalid(true);
            event.currentTarget.setCustomValidity(
              'Inserisci un valore valido per il tipo indicato.',
            );
          }
        }}
      />
      {invalid && (
        <small role="alert">Valore non valido ({parameter.type}).</small>
      )}
    </label>
  );
}
