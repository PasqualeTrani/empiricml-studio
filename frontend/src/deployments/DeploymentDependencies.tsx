import { useEffect, useState } from 'react';
import { post } from '../api';

interface Resource {
  name: string;
  origin?: string;
  source?: Record<string, unknown>;
  definition?: { nodes: { id: string; label?: string; operation: string }[] };
}
interface Preview {
  resources: Record<string, Resource>;
  replacedSchedules: {
    ownerId: string;
    cron: string;
    timezone: string;
    paused: boolean;
  }[];
}

export function DeploymentDependencies({
  projectId,
  experimentId,
  trainingEtlId,
  inferenceEtlId,
}: {
  projectId: string;
  experimentId: string;
  trainingEtlId: string;
  inferenceEtlId: string;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setPreview(null);
    if (trainingEtlId && inferenceEtlId)
      void post<Preview>(`/projects/${projectId}/deployments/preview`, {
        experimentId,
        trainingEtlId,
        inferenceEtlId,
      })
        .then((result) => {
          if (alive) {
            setPreview(result);
            setError('');
          }
        })
        .catch((failure) => {
          if (alive) setError(String(failure));
        });
    return () => {
      alive = false;
    };
  }, [projectId, experimentId, trainingEtlId, inferenceEtlId]);
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <FrozenResources resources={preview.resources} />
          <h4>Pianificazioni autonome sostituite</h4>
          <ul>
            {preview.replacedSchedules.map((schedule) => (
              <li key={schedule.ownerId}>
                {preview.resources[schedule.ownerId]?.name} · {schedule.cron} (
                {schedule.timezone}) · {schedule.paused ? 'In pausa' : 'Attiva'}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function FrozenResources({
  resources,
}: {
  resources: Record<string, Resource>;
}) {
  return (
    <details>
      <summary>Dipendenze congelate</summary>
      <ul>
        {Object.entries(resources).map(([id, resource]) => (
          <li key={id}>
            <strong>{resource.name}</strong>
            {resource.definition ? (
              <ol>
                {resource.definition.nodes.map((node) => (
                  <li key={node.id}>{node.label || node.operation}</li>
                ))}
              </ol>
            ) : (
              <p>
                {resource.origin} ·{' '}
                {String(resource.source?.query || resource.source?.path || '')}
              </p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
