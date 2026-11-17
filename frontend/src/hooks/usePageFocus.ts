import { RefObject, useEffect, useRef } from 'react';
import { hasOperationalModal } from './modalStack';

// Pages allow normal tab navigation. Nested dialogs and dragging own Escape first.
export function usePageFocus(
  active: boolean,
  onBack: () => void,
  focus: RefObject<HTMLElement | null>,
) {
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  }, [onBack]);
  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = setTimeout(() => {
      if (!hasOperationalModal()) focus.current?.focus();
    }, 50);
    const handleKey = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        hasOperationalModal()
      )
        return;
      event.preventDefault();
      back.current();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [active, focus]);
}
