import { useState } from 'react';
import { filterColumns, filterValues } from './filterValues';
import type { Filter, Formula, Source } from './types';

export function Filters({
  value,
  sources,
  formulas = [],
  onChange,
  label = 'Filtri',
}: {
  value: Filter[];
  sources: Source[];
  formulas?: Formula[];
  onChange: (value: Filter[]) => void;
  label?: string;
}) {
  const [datasetId, setDataset] = useState(sources[0]?.id || '');
  const [column, setColumn] = useState('');
  const [op, setOp] = useState<Filter['op']>('in');
  const [input, setInput] = useState('');
  const source = sources.find((s) => s.id === datasetId) || sources[0];
  const columns = filterColumns(source, formulas);
  const [error, setError] = useState('');
  function add() {
    if (!source || !column) return;
    try {
      const dtype = columns.find((c) => c.name === column)?.type || '';
      const values = filterValues(input, dtype, op);
      onChange([...value, { datasetId: source.id, column, op, values }]);
      setInput('');
      setError('');
    } catch (failure) {
      setError(String(failure));
    }
  }
  return (
    <details className="dashboard-filters">
      <summary>
        {label} ({value.length})
      </summary>
      {error && <p role="alert">{error}</p>}
      <div className="dashboard-filter-list">
        {value.map((f, i) => (
          <button
            type="button"
            key={i}
            onClick={() => onChange(value.filter((_, n) => n !== i))}
            title="Rimuovi filtro"
          >
            {f.column} · {f.op} · {f.values.join(' / ')} ×
          </button>
        ))}
      </div>
      <div className="dashboard-filter-fields">
        <select
          aria-label={`${label}: dataset`}
          value={source?.id || ''}
          onChange={(e) => {
            setDataset(e.target.value);
            setColumn('');
          }}
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label}: colonna`}
          value={column}
          onChange={(e) => setColumn(e.target.value)}
        >
          <option value="">Colonna…</option>
          {columns.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
        <select
          aria-label={`${label}: operatore`}
          value={op}
          onChange={(e) => setOp(e.target.value as Filter['op'])}
        >
          <option value="in">Uno dei valori</option>
          <option value="contains">Contiene</option>
          <option value="range">Intervallo</option>
          <option value="missing">Mancante</option>
          <option value="present">Presente</option>
        </select>
        {!['missing', 'present'].includes(op) && (
          <input
            aria-label={`${label}: valori`}
            placeholder={
              op === 'range' ? 'Minimo;massimo' : 'Valori separati da ;'
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        )}
        <button type="button" onClick={add} disabled={!column}>
          Applica filtro
        </button>
      </div>
    </details>
  );
}
