import { useLayoutEffect, useRef, useState } from 'react';
import type { Dashboard } from './types';
export function useDashboardNavigation() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const focus = useRef<HTMLElement | null>(null);
  const scroll = useRef(0);
  useLayoutEffect(() => {
    if (!dashboard && focus.current) {
      focus.current.focus({ preventScroll: true });
      window.scrollTo(0, scroll.current);
    }
  }, [dashboard]);
  function openDashboard(value: Dashboard) {
    focus.current = document.activeElement as HTMLElement;
    scroll.current = window.scrollY;
    setDashboard(value);
  }
  return { dashboard, setDashboard, openDashboard };
}
