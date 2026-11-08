import { useEffect, useState } from 'react';
import cronstrue from 'cronstrue';
import 'cronstrue/locales/it';
import { api, post } from '../api';

export interface CronSpec {
  cron: string;
  timezone: string;
}
interface Schedule extends CronSpec {
  revision: number;
  paused: boolean;
  controlledBy: string[];
  effective: boolean;
  error?: string;
}
export const defaultCron = (): CronSpec => ({
  cron: '0 0 * * *',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
});

function scheduleTimezone(schedule: Schedule) {
  return schedule.revision === 0 ? defaultCron().timezone : schedule.timezone;
}

export function CronFields({
  value,
  onChange,
}: {
  value: CronSpec;
  onChange: (value: CronSpec) => void;
}) {
  const { cron, timezone } = value;
  const [preview, setPreview] = useState<string[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      void post<{ occurrences: string[] }>('/cron/preview', { cron, timezone })
        .then((result) => {
          if (alive) {
            setPreview(result.occurrences);
            setError('');
          }
        })
        .catch((failure) => {
          if (alive) {
            setError(String(failure));
            setPreview([]);
          }
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [cron, timezone]);
  let description = '';
  try {
    description = cronstrue.toString(value.cron, {
      locale: 'it',
      logicalAndDayFields: false,
      use24HourTimeFormat: true,
    });
  } catch {
    /* Backend validation supplies the error. */
  }
  return (
    <div className="space-y-2">
      <label>
        Cron (cinque campi)
        <input
          className="input"
          value={value.cron}
          onChange={(e) => onChange({ ...value, cron: e.target.value })}
        />
      </label>
      <label>
        Fuso orario IANA
        <input
          className="input"
          value={value.timezone}
          onChange={(e) => onChange({ ...value, timezone: e.target.value })}
        />
      </label>
      <p>{description}</p>
      {error && <p role="alert">{error}</p>}
      <ol className="text-xs">
        {preview.map((date) => (
          <li key={date}>
            {formatOccurrence(date, value.timezone)} ({value.timezone})
          </li>
        ))}
      </ol>
      <p className="text-xs text-slate-400">
        Ora legale: gli orari inesistenti vengono saltati; quelli ripetuti
        vengono eseguiti una sola volta.
      </p>
    </div>
  );
}

export function ScheduleEditor({
  resourceId,
  purpose = 'refresh',
  title = 'Pianificazione autonoma',
}: {
  resourceId: string;
  purpose?: string;
  title?: string;
}) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/resources/${resourceId}/schedules/${purpose}`;
  useEffect(() => {
    let alive = true;
    void api<Schedule>(path)
      .then((result) => {
        if (alive)
          setSchedule({ ...result, timezone: scheduleTimezone(result) });
      })
      .catch((failure) => {
        if (alive) setError(String(failure));
      });
    return () => {
      alive = false;
    };
  }, [path]);
  async function save() {
    if (!schedule) return;
    setBusy(true);
    setError('');
    try {
      setSchedule(
        await api<Schedule>(path, {
          method: 'PUT',
          body: JSON.stringify({
            cron: schedule.cron,
            timezone: schedule.timezone,
            revision: schedule.revision,
            paused: schedule.paused,
          }),
        }),
      );
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card p-3">
      <summary>{title}</summary>
      {schedule && (
        <fieldset disabled={busy} className="space-y-3">
          {schedule.controlledBy.length > 0 && (
            <p>
              Questa pianificazione è sostituita dai deploy:{' '}
              {schedule.controlledBy.join(', ')}. Le impostazioni autonome
              saranno ripristinate alla rimozione dell’ultimo deploy.
            </p>
          )}
          <CronFields
            value={schedule}
            onChange={(value) => setSchedule({ ...schedule, ...value })}
          />
          <label>
            <input
              type="checkbox"
              checked={schedule.paused}
              onChange={(e) =>
                setSchedule({ ...schedule, paused: e.target.checked })
              }
            />{' '}
            In pausa
          </label>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void save()}
          >
            Salva pianificazione
          </button>
          {schedule.error && <p role="alert">{schedule.error}</p>}
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}

function formatOccurrence(date: string, timezone: string) {
  try {
    return new Intl.DateTimeFormat('it-IT', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(date));
  } catch {
    return 'Fuso orario non valido';
  }
}
