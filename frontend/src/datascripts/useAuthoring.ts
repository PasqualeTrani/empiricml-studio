import { useEffect, useRef } from 'react';
import { post } from '../api';
import { DEFAULT_CODE, type Authoring, type Mode } from './types';

type Settings = { mode: Mode; source: Record<string, unknown> };
interface Props {
  projectId: string;
  value: Authoring;
  onChange: (value: Authoring) => void;
  onError: (error: string) => void;
  onPending: (pending: boolean) => void;
}

function associate(previous: Authoring, settings: Settings): Authoring {
  const next = {
    ...previous,
    ...settings,
    connections: { ...previous.connections },
    files: { ...previous.files },
  };
  delete next.connections.source;
  delete next.files.source;
  if (settings.mode === 'file' && settings.source.fileId)
    next.files.source = String(settings.source.fileId);
  if (settings.mode === 'connection' && settings.source.connectorId)
    next.connections.source = String(settings.source.connectorId);
  return next;
}
function complete({ mode, source }: Settings) {
  if (mode === 'code') return true;
  if (mode === 'file') return !!source.fileId;
  return !!source.connectorId && !!(source.query || source.path);
}

interface GenerationState {
  value: Authoring;
  version: number;
}
interface Callbacks {
  apply: (value: Authoring) => void;
  onError: Props['onError'];
  onPending: Props['onPending'];
}
async function regenerate(
  request: {
    projectId: string;
    settings: Settings;
    code: string;
    version: number;
  },
  state: GenerationState,
  callbacks: Callbacks,
) {
  const { projectId, settings, code, version } = request;
  const { apply, onError, onPending } = callbacks;
  onPending(true);
  try {
    const template =
      settings.mode === 'code'
        ? { code: DEFAULT_CODE }
        : await post<{ code: string }>(
            `/projects/${projectId}/datascript-template`,
            settings,
          );
    // Configuration changes and edits made during generation take precedence.
    if (version !== state.version || state.value.code !== code) return;
    apply({ ...state.value, code: template.code, lastTemplate: template.code });
  } catch (error) {
    if (version === state.version) onError(String(error));
  } finally {
    if (version === state.version) onPending(false);
  }
}

export function useAuthoring({
  projectId,
  value,
  onChange,
  onError,
  onPending,
}: Props) {
  const state = useRef<GenerationState>({ value, version: 0 }).current;
  state.value = value;
  useEffect(
    () => () => {
      state.version++;
    },
    [state],
  );
  const apply = (next: Authoring) => {
    state.value = next;
    onChange(next);
  };
  async function configure(mode: Mode, source: Record<string, unknown>) {
    const previous = state.value;
    if (
      previous.code !== previous.lastTemplate &&
      !window.confirm(
        'Sostituire il codice Python personalizzato con il modello generato?',
      )
    )
      return;
    const version = ++state.version;
    const settings = { mode, source };
    apply(associate(previous, settings));
    onError('');
    onPending(false);
    if (complete(settings))
      await regenerate(
        { projectId, settings, code: previous.code, version },
        state,
        { apply, onError, onPending },
      );
  }
  function editCode(code: string) {
    if (code === state.value.code) return;
    state.version++;
    onPending(false);
    apply({ ...state.value, code });
  }
  return { configure, editCode };
}
