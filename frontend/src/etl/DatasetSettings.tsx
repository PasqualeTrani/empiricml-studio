import './form.css';
import { useEffect, useState } from 'react';
import { post } from '../api';

export interface DatasetSettings {
  partitionMode: 'none' | 'version' | 'time';
  granularity: 'year' | 'month' | 'day' | 'hour' | 'minute';
  cron: string | null;
}
export const defaultSettings: DatasetSettings = {
  partitionMode: 'none',
  granularity: 'day',
  cron: null,
};

export function DatasetSettingsFields({
  value,
  onChange,
  locked = false,
  managedBy,
  temporalOnly = false,
}: {
  value: DatasetSettings;
  onChange: (value: DatasetSettings) => void;
  locked?: boolean;
  managedBy?: string | null;
  temporalOnly?: boolean;
}) {
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setNext('');
    setError('');
    if (!value.cron) return;
    const timer = setTimeout(() => {
      void post<{ nextRunAt: string }>('/dataset-schedule', { ...value }).then(
        (result) => {
          if (!controller.signal.aborted) setNext(result.nextRunAt);
        },
        (failure) => {
          if (!controller.signal.aborted) setError(String(failure));
        },
      );
    }, 400);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [value]);
  return (
    <fieldset className="space-y-3" disabled={!!managedBy}>
      <ScheduleOwner name={managedBy} />
      <legend>Partizioni e schedulazione</legend>
      <label>
        Partizionamento
        <select
          disabled={locked || temporalOnly}
          value={value.partitionMode}
          onChange={(e) =>
            onChange({
              ...value,
              partitionMode: e.target.value as DatasetSettings['partitionMode'],
            })
          }
        >
          <option value="none">Non partizionato</option>
          <option value="version">Versionamento</option>
          <option value="time">Temporale</option>
        </select>
      </label>
      {value.partitionMode === 'time' && (
        <label>
          Granularità UTC
          <select
            disabled={locked}
            value={value.granularity}
            onChange={(e) =>
              onChange({
                ...value,
                granularity: e.target.value as DatasetSettings['granularity'],
              })
            }
          >
            <option value="year">Annuale</option>
            <option value="month">Mensile</option>
            <option value="day">Giornaliera</option>
            <option value="hour">Oraria</option>
            <option value="minute">Minutale</option>
          </select>
        </label>
      )}
      {locked && (
        <p>Partizionamento bloccato dopo la prima generazione riuscita.</p>
      )}
      <label className="dataset-schedule-toggle">
        Schedulazione UTC
        <input
          type="checkbox"
          checked={value.cron !== null}
          onChange={(e) =>
            onChange({ ...value, cron: e.target.checked ? '0 0 * * *' : null })
          }
        />
      </label>
      {value.cron !== null && (
        <label>
          Cron UTC (5 campi)
          <input
            required
            value={value.cron}
            placeholder="0 0 * * *"
            onChange={(e) => onChange({ ...value, cron: e.target.value })}
          />
        </label>
      )}
      {next && (
        <p>Prossima esecuzione: {next.replace('T', ' ').slice(0, 16)} UTC</p>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}

export function ReadModeSelect({
  value,
  onChange,
  label = 'Lettura dataset',
}: {
  value: 'latest' | 'all';
  onChange: (value: 'latest' | 'all') => void;
  label?: string;
}) {
  return (
    <label>
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as 'latest' | 'all')}
      >
        <option value="latest">Ultima partizione</option>
        <option value="all">Tutte le partizioni</option>
      </select>
    </label>
  );
}

function ScheduleOwner({ name }: { name?: string | null }) {
  return name ? <p>Gestita dalla pipeline {name}</p> : null;
}
