import { useEffect, useRef, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { post } from '../api';
import { Laboratory } from '../types/empiric';

interface Comparison {
  passed: boolean;
  metrics: Record<
    string,
    {
      improvementPercent: number | null;
      worseFolds: number;
      pValue: number | null;
      passed: boolean;
    }
  >;
}
function useComparison(
  laboratoryId: string,
  reference: string,
  candidate: string,
) {
  const [result, setResult] = useState<Comparison | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const currentRequest = useRef(0);
  useEffect(() => {
    setResult(null);
    setError('');
    setBusy(false);
    return () => {
      currentRequest.current += 1;
    };
  }, [reference, candidate, laboratoryId]);
  const compare = async () => {
    const request = ++currentRequest.current;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const comparison = await post<Comparison>(
        `/laboratories/${laboratoryId}/comparisons`,
        {
          referenceId: reference,
          candidateId: candidate,
        },
      );
      if (request === currentRequest.current) setResult(comparison);
    } catch (e) {
      if (request === currentRequest.current) setError(String(e));
    } finally {
      if (request === currentRequest.current) setBusy(false);
    }
  };
  return { result, error, busy, compare };
}

export function ComparisonPanel({ laboratory }: { laboratory: Laboratory }) {
  const [reference, setReference] = useState('');
  const [candidate, setCandidate] = useState('');
  const { result, error, busy, compare } = useComparison(
    laboratory.id,
    reference,
    candidate,
  );
  const completed = laboratory.experiments.filter(
    (e) => e.status === 'completed',
  );
  if (completed.length < 2) return null;
  return (
    <section className="results-panel comparison-panel">
      <h2>
        <GitCompare size={18} aria-hidden="true" /> Confronta esperimenti
      </h2>
      <p>
        {laboratory.comparisonDetail} · Tutte le metriche devono superare il
        criterio.
      </p>
      <div className="comparison-controls">
        {[
          { label: 'Riferimento', value: reference, set: setReference },
          { label: 'Candidato', value: candidate, set: setCandidate },
        ].map((item) => (
          <label key={item.label}>
            {item.label}
            <select
              value={item.value}
              onChange={(e) => {
                item.set(e.target.value);
              }}
            >
              <option value="">Scegli esperimento</option>
              {completed.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          className="primary-action"
          disabled={busy || !reference || !candidate || reference === candidate}
          onClick={() => void compare()}
        >
          {busy ? 'Confronto in corso…' : 'Confronta'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <p role="status" className="comparison-verdict">
            {result.passed
              ? 'Il candidato supera il criterio di confronto.'
              : 'Il candidato non supera il criterio di confronto.'}
          </p>
          <div className="table-scroll">
            <table
              className="native-table"
              aria-label="Confronto delle metriche"
            >
              <thead>
                <tr>
                  {[
                    'Metrica',
                    'Miglioramento (%)',
                    'Fold peggiori',
                    'p-value',
                    'Esito',
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(result.metrics).map(([name, value]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td className="numeric">
                      {value.improvementPercent?.toFixed(4) ?? '—'}
                    </td>
                    <td className="numeric">{value.worseFolds}</td>
                    <td className="numeric">
                      {value.pValue?.toFixed(6) ?? '—'}
                    </td>
                    <td>{value.passed ? 'Superato' : 'Non superato'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
