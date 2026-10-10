import { InvalidEvent } from 'react';

/** Let native validation focus inputs inside collapsed disclosures. */
export function revealInvalidField(event: InvalidEvent<HTMLFormElement>) {
  let parent = (event.target as HTMLElement).parentElement;
  while (parent && parent !== event.currentTarget) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
    parent = parent.parentElement;
  }
}
