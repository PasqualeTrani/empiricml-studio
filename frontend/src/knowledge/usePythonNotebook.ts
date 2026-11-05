import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { NotebookBridge } from './notebookBridge';
import type { Environment } from './ProjectEnvironment';
import type { PythonNotebook } from './types';

export function usePythonNotebook(initial: PythonNotebook) {
  const [resource, setResource] = useState(initial);
  const frame = useRef<HTMLIFrameElement>(null);
  const [launch, setLaunch] = useState<{ url: string; origin: string } | null>(
    null,
  );
  const [environment, setEnvironment] = useState<Environment | null>(null);
  const [showEnvironment, setShowEnvironment] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [launchAttempt, setLaunchAttempt] = useState(0);
  useEnvironmentPolling(initial.projectId, { setEnvironment, setError });
  useNotebookLaunch(
    resource.id,
    Boolean(environment?.activeVersion),
    launchAttempt,
    {
      setLaunch,
      setReady,
      setError,
    },
  );
  useEffect(() => {
    if (!launch || !frame.current) return;
    let request = 0;
    let active = true;
    const bridge = new NotebookBridge(frame.current, launch, {
      ready: () => setReady(true),
      environment: () => setShowEnvironment(true),
      error: setError,
      resource: (id) => {
        const current = ++request;
        void api<PythonNotebook>(`/python-notebooks/${id}`)
          .then((next) => {
            if (
              active &&
              current === request &&
              next.projectId === initial.projectId
            )
              setResource(next);
          })
          .catch((failure) => setError(String(failure)));
      },
    });
    window.addEventListener('message', bridge.message);
    window.addEventListener('studio-before-navigate', bridge.beforeNavigate);
    return () => {
      window.removeEventListener('message', bridge.message);
      window.removeEventListener(
        'studio-before-navigate',
        bridge.beforeNavigate,
      );
      active = false;
      bridge.dispose();
    };
  }, [launch]);
  return {
    resource,
    frame,
    launch,
    environment,
    showEnvironment,
    setShowEnvironment,
    error,
    ready,
    retry: () => {
      if (!ready) setLaunchAttempt((attempt) => attempt + 1);
    },
  };
}

function useEnvironmentPolling(
  projectId: string,
  setters: {
    setEnvironment: (value: Environment) => void;
    setError: (value: string) => void;
  },
) {
  const { setEnvironment, setError } = setters;
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        setEnvironment(
          await api<Environment>(`/projects/${projectId}/python-environment`, {
            signal: controller.signal,
          }),
        );
      } catch (failure) {
        if (!controller.signal.aborted) setError(String(failure));
      }
    };
    void refresh();
    const interval = setInterval(refresh, 2000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [projectId]);
}

function useNotebookLaunch(
  identifier: string,
  available: boolean,
  attempt: number,
  setters: {
    setLaunch: (value: { url: string; origin: string }) => void;
    setReady: (value: boolean) => void;
    setError: (value: string) => void;
  },
) {
  const { setLaunch, setReady, setError } = setters;
  useEffect(() => {
    let active = true;
    if (available)
      void post<{ url: string; origin: string }>(
        `/python-notebooks/${identifier}/launch`,
        {},
      )
        .then((value) => {
          if (active) {
            setReady(false);
            setLaunch(value);
          }
        })
        .catch((failure) => {
          if (active) setError(String(failure));
        });
    return () => {
      active = false;
    };
  }, [identifier, available, attempt]);
}
