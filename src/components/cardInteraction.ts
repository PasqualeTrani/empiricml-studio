import { KeyboardEvent } from 'react';

export function cardInteraction(onOpen: () => void) {
  return {
    tabIndex: 0,
    role: 'button',
    onClick: onOpen,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onOpen();
      }
    },
  };
}
