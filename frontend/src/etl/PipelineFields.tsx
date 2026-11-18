import type { Pipeline } from '../pipelines/types';
import type { EtlNodeSchema } from './types';

export function pipelineIssue(
  values: Record<string, unknown>,
  pipelines: Pipeline[],
  schema?: EtlNodeSchema,
) {
  const selected = pipelines.find(
    (p) => p.id === values.pipelineId && p.latestSuccessfulRunId,
  );
  if (!selected) return 'Seleziona una pipeline con un allenamento riuscito.';
  const name = values.predictionColumn ?? 'prediction';
  if (typeof name !== 'string' || !name.trim())
    return 'Inserisci il nome della colonna previsione.';
  if (name.startsWith('__studio_')) return 'Il nome della colonna è riservato.';
  if (
    schema?.inputs.some((input) => input.columns?.some((c) => c.name === name))
  )
    return 'La colonna esiste già: scegli un altro nome.';
  return '';
}

export function PipelineFields({
  values,
  pipelines,
  schema,
  onChange,
}: {
  values: Record<string, unknown>;
  pipelines: Pipeline[];
  schema?: EtlNodeSchema;
  onChange: (values: Record<string, unknown>) => void;
}) {
  const available = pipelines.filter((p) => p.latestSuccessfulRunId);
  const selected = available.find((p) => p.id === values.pipelineId);
  const issue = pipelineIssue(values, pipelines, schema);
  return (
    <>
      <label>
        Pipeline
        <select
          value={String(values.pipelineId || '')}
          onChange={(e) => onChange({ ...values, pipelineId: e.target.value })}
        >
          <option value="">Seleziona pipeline</option>
          {!!values.pipelineId && !selected && (
            <option value={String(values.pipelineId)}>
              Pipeline non disponibile ({String(values.pipelineId)})
            </option>
          )}
          {available.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Colonna previsione
        <input
          value={String(values.predictionColumn ?? 'prediction')}
          onChange={(e) =>
            onChange({ ...values, predictionColumn: e.target.value })
          }
        />
      </label>
      {selected?.inference?.problem === 'binary' && (
        <p>
          Probabilità della classe positiva:{' '}
          {String(selected.inference.positiveClass)}
        </p>
      )}
      {issue && <p role="alert">{issue}</p>}
    </>
  );
}
