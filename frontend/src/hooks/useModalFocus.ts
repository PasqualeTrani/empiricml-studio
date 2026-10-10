import { useEffect, useRef, RefObject } from 'react';

export function useModalFocus(
  isOpen: boolean,
  onClose: () => void,
  inputRef: RefObject<HTMLElement | null>,
) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const previous = document.activeElement as HTMLElement | null;
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
      if (event.key !== 'Tab') return;
      trapFocus(event, inputRef.current?.closest('[role=dialog]'));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, inputRef]);
}

function trapFocus(event: KeyboardEvent, dialog: Element | null | undefined) {
  const items = Array.from(
    dialog?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]',
    ) || [],
  ).filter(isVisibleControl);
  const first = items[0],
    last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  }
  if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}

function isVisibleControl(item: HTMLElement) {
  if (item.closest('[hidden]')) return false;
  let parent = item.parentElement;
  while (parent) {
    if (
      parent instanceof HTMLDetailsElement &&
      !parent.open &&
      !parent.querySelector(':scope > summary')?.contains(item)
    )
      return false;
    parent = parent.parentElement;
  }
  return true;
}
