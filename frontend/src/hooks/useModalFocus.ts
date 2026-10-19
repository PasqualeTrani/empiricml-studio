import { useEffect, useRef, RefObject } from 'react';
import { isTopModal, registerModal } from './modalStack';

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
    const dialog = inputRef.current?.closest<HTMLElement>('[role=dialog]');
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const unregister = registerModal(dialog);
    const timer = setTimeout(() => {
      if (isTopModal(dialog)) inputRef.current?.focus();
    }, 50);
    const handleKeyDown = (event: KeyboardEvent) =>
      handleModalKey(event, dialog, close.current);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      const wasTop = isTopModal(dialog);
      unregister();
      if (wasTop) restoreFocus(previous);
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
  if (
    !event.shiftKey &&
    (document.activeElement === last ||
      !dialog?.contains(document.activeElement))
  ) {
    event.preventDefault();
    first?.focus();
  }
}

function isVisibleControl(item: HTMLElement) {
  if (item.closest('[hidden], [inert]')) return false;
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

function handleModalKey(
  event: KeyboardEvent,
  dialog: HTMLElement,
  onClose: () => void,
) {
  if (!isTopModal(dialog) || event.defaultPrevented) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    onClose();
  }
  if (event.key === 'Tab') trapFocus(event, dialog);
}

function restoreFocus(previous: HTMLElement | null) {
  if (previous?.isConnected) previous.focus();
  else {
    const controls = document.querySelectorAll<HTMLElement>(
      '[role="dialog"] button:not(:disabled), [role="dialog"] input:not(:disabled), .experiment-page button:not(:disabled)',
    );
    Array.from(controls).find(isVisibleControl)?.focus();
  }
}
