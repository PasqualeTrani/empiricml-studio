import { DeploymentDependencies } from './DeploymentDependencies';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import type { Etl } from '../etl/types';
import { useModalFocus } from '../hooks/useModalFocus';
import { CronFields, defaultCron } from './ScheduleEditor';

export function DeployDialog({
  projectId,
  experimentId,
  onClose,
}: {
  projectId: string;
  experimentId: string;
  onClose: () => void;
}) {
  const [etls, setEtls] = useState<Etl[]>([]);
  const [name, setName] = useState('');
  const [trainingEtlId, setTraining] = useState('');
  const [inferenceEtlId, setInference] = useState('');
  const [trainingSchedule, setTrainingSchedule] = useState(defaultCron);
  const [inferenceSchedule, setInferenceSchedule] = useState(defaultCron);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef({ signature: '', id: crypto.randomUUID() });
  const focus = useRef<HTMLInputElement>(null);
  useModalFocus(
    true,
    () => {
      if (!busy) onClose();
    },
    focus,
  );
  useEtlChoices(projectId, setEtls, setError);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    const body = {
      name,
      experimentId,
      trainingEtlId,
      inferenceEtlId,
      trainingSchedule,
      inferenceSchedule,
    };
    const signature = JSON.stringify(body);
    if (request.current.signature !== signature)
      request.current = { signature, id: crypto.randomUUID() };
    try {
      await post(`/projects/${projectId}/deployments`, {
        ...body,
        requestId: request.current.id,
      });
      onClose();
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="editor-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80"
      role="dialog"
      aria-modal="true"
      aria-label="Deploy esperimento"
    >
      <form
        className="card p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2>Deploy esperimento</h2>
        <fieldset disabled={busy} className="space-y-4">
          <label>
            Nome
            <input
              ref={focus}
              required
              minLength={3}
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {[
            {
              label: 'ETL di training',
              value: trainingEtlId,
              set: setTraining,
            },
            {
              label: 'ETL di inferenza',
              value: inferenceEtlId,
              set: setInference,
            },
          ].map((item) => (
            <label key={item.label} className="block">
              {item.label}
              <select
                required
                className="input"
                value={item.value}
                onChange={(e) => item.set(e.target.value)}
              >
                <option value="">Seleziona ETL</option>
                {etls.map((etl) => (
                  <option key={etl.id} value={etl.id}>
                    {etl.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p>
            La configurazione dell’esperimento e la logica delle dipendenze
            saranno congelate. Le pianificazioni autonome dei due ETL principali
            saranno sostituite.
          </p>
          <DeploymentDependencies
            projectId={projectId}
            experimentId={experimentId}
            trainingEtlId={trainingEtlId}
            inferenceEtlId={inferenceEtlId}
          />
          <h3>Training</h3>
          <CronFields value={trainingSchedule} onChange={setTrainingSchedule} />
          <h3>Inferenza</h3>
          <CronFields
            value={inferenceSchedule}
            onChange={setInferenceSchedule}
          />
          <p>
            Il primo training sarà seguito immediatamente dall’inferenza. I file
            del PC useranno l’ultima versione caricata.
          </p>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={onClose}
          >
            Annulla
          </button>
          <button className="btn-primary" disabled={busy}>
            {busy ? 'Creazione…' : 'Crea deploy'}
          </button>
        </div>
      </form>
    </div>
  );
}

function useEtlChoices(
  projectId: string,
  setEtls: (items: Etl[]) => void,
  setError: (message: string) => void,
) {
  useEffect(() => {
    let alive = true;
    void api<Etl[]>(`/projects/${projectId}/etls`)
      .then((result) => {
        if (alive) setEtls(result);
      })
      .catch((failure) => {
        if (alive) setError(String(failure));
      });
    return () => {
      alive = false;
    };
  }, [projectId, setEtls, setError]);
}
