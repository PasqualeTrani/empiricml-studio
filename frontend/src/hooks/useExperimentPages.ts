import { useRef, useState } from 'react';
import {
  AnalysisFocus,
  EditorConfiguration,
  Experiment,
} from '../types/empiric';

type ExperimentPage =
  | { kind: 'editor'; configuration?: EditorConfiguration }
  | { kind: 'detail'; experiment: Experiment; focus?: AnalysisFocus };

export function useExperimentPages() {
  const [page, setPage] = useState<ExperimentPage>();
  const [busy, updateBusy] = useState(false);
  const sending = useRef(false);
  const setBusy = (value: boolean) => {
    sending.current = value;
    updateBusy(value);
  };
  const origin = useRef<
    { element: HTMLElement | null; scroll: number } | undefined
  >(undefined);
  const open = (next: ExperimentPage) => {
    if (sending.current) return;
    if (!page)
      origin.current = {
        element: document.activeElement as HTMLElement | null,
        scroll: window.scrollY,
      };
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const close = () => {
    if (sending.current) return;
    setPage(undefined);
    requestAnimationFrame(() => {
      origin.current?.element?.focus({ preventScroll: true });
      window.scrollTo({
        top: origin.current?.scroll || 0,
        behavior: 'instant',
      });
    });
  };
  return {
    page,
    busy,
    setBusy,
    close,
    openEditor: (configuration?: EditorConfiguration) =>
      open({ kind: 'editor', configuration }),
    inspect: (experiment: Experiment, focus?: AnalysisFocus) =>
      open({ kind: 'detail', experiment, focus }),
    home: (navigate: () => void) => {
      if (sending.current) return;
      setPage(undefined);
      navigate();
    },
  };
}
