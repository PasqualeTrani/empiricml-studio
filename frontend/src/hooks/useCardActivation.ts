import { KeyboardEvent, MouseEvent } from 'react';
import { useDragDropManager } from '@dnd-kit/react';

export function useCardActivation(onActivate: () => void) {
  const manager = useDragDropManager();
  const activate = () => {
    if (manager?.dragOperation.status.idle !== false) onActivate();
  };
  return {
    onDoubleClick: (event: MouseEvent<HTMLElement>) => {
      event.currentTarget.focus();
      activate();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented)
        return;
      event.preventDefault();
      activate();
    },
  };
}
