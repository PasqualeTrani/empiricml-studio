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
    | {
        element: HTMLElement | null;
        scroll: number;
        container: HTMLElement | null;
      }
    | undefined
  >(undefined);
  const open = (next: ExperimentPage) => {
    if (sending.current) return;
    if (!page)
      origin.current = {
        element: document.activeElement as HTMLElement | null,
        scroll:
          document.querySelector('.resource-window-content')?.scrollTop ??
          window.scrollY,
        container: document.querySelector<HTMLElement>(
          '.resource-window-content',
        ),
      };
    setPage(next);
    scrollToPosition(origin.current, 0);
  };
  const close = () => {
    if (sending.current) return;
    setPage(undefined);
    requestAnimationFrame(() => {
      origin.current?.element?.focus({ preventScroll: true });
      scrollToPosition(origin.current);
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

function scrollToPosition(
  origin?: { container: HTMLElement | null; scroll: number },
  offset?: number,
) {
  const top = offset ?? origin?.scroll ?? 0;
  if (origin?.container) origin.container.scrollTop = top;
  else window.scrollTo({ top, behavior: 'instant' });
}
