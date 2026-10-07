import { useEffect, RefObject } from 'react';

export function useModalFocus(
  isOpen: boolean,
  onClose: () => void,
  inputRef: RefObject<HTMLInputElement | null>,
) {
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, inputRef]);
}
