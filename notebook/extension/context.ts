export async function studioContext() {
  const base = window.location.pathname.match(/^\/p\/[^/]+\//)?.[0];
  if (!base) throw new Error('Studio project context is missing');
  const response = await fetch(`${base}studio/context`);
  if (!response.ok) throw new Error('Studio project authorization failed');
  return { base, ...(await response.json()) } as {
    base: string;
    projectId: string;
    name: string;
    parentOrigin: string;
  };
}
