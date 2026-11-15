import { useState } from 'react';
import { api, post } from '../api';
import { useAutosave } from '../knowledge/useAutosave';
import { useRun } from './useRun';
import { submit } from './requests';
import { payload, type Datascript } from './types';

const write = (value: Datascript, revision: number) =>
  api<Datascript>(`/datascripts/${value.id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...payload(value), revision }),
  });

export function useEditor(initial: Datascript, initialError: string) {
  const saved = useAutosave(initial, write, payload);
  const { value, edit } = saved;
  const [error, setError] = useState(initialError);
  const [validation, setValidation] = useState('');
  const [busy, setBusy] = useState(false);
  const [libraries, setLibraries] = useState(false);
  const { run, environment, script, refresh } = useRun(initial, setError);
  const active = ['queued', 'running'].includes(run?.status || '');
  const ready =
    environment?.activeVersion && environment.operation.status !== 'approved';
  async function execute() {
    setBusy(true);
    setError('');
    try {
      if (await saved.flush()) {
        await submit(saved.current());
        await refresh();
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  async function validate() {
    try {
      const result = await post<{
        error: { message: string; line: number } | null;
      }>('/datascript-code/validate', { code: value.code });
      setValidation(
        result.error
          ? `Riga ${result.error.line}: ${result.error.message}`
          : 'Codice valido',
      );
    } catch (failure) {
      setError(String(failure));
    }
  }
  return {
    saved,
    value,
    edit,
    error,
    setError,
    validation,
    setValidation,
    busy,
    libraries,
    setLibraries,
    run,
    script,
    active,
    ready,
    execute,
    validate,
  };
}
