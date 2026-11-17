// Restore each element's original inert state before isolating the top dialog.
const dialogs: HTMLElement[] = [];
const inertElements = new Map<HTMLElement, boolean>();
let overflow = '';

function isolateTopDialog() {
  for (const [element, inert] of inertElements) element.inert = inert;
  inertElements.clear();
  let current = dialogs.at(-1);
  while (current && current !== document.body) {
    for (const sibling of current.parentElement?.children || []) {
      if (sibling === current || !(sibling instanceof HTMLElement)) continue;
      inertElements.set(sibling, sibling.inert);
      sibling.inert = true;
    }
    current = current.parentElement || undefined;
  }
}

export function registerModal(dialog: HTMLElement) {
  if (!dialogs.length) {
    overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  dialogs.push(dialog);
  isolateTopDialog();
  return () => {
    dialogs.splice(dialogs.indexOf(dialog), 1);
    isolateTopDialog();
    if (!dialogs.length) document.body.style.overflow = overflow;
  };
}

export function isTopModal(dialog: HTMLElement) {
  return dialogs.at(-1) === dialog;
}

export function hasOperationalModal() {
  return dialogs.some(
    (dialog) => !dialog.classList.contains('resource-window'),
  );
}
