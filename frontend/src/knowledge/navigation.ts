export type NavigationDetail = {
  waitUntil: (pending: Promise<boolean>) => void;
};

// Synchronous preventDefault remains compatible with the ETL navigation guard.
export async function navigateStudio(action: () => void) {
  const pending: Promise<boolean>[] = [];
  const event = new CustomEvent<NavigationDetail>('studio-before-navigate', {
    cancelable: true,
    detail: { waitUntil: (promise) => pending.push(promise) },
  });
  if (!window.dispatchEvent(event)) return;
  const results = await Promise.all(pending);
  if (results.every(Boolean)) action();
}
