export function enabledVersions(
  ids: string[],
  versions: Record<string, string>,
) {
  if (ids.some((id) => !versions[id])) return null;
  return Object.fromEntries(ids.map((id) => [id, versions[id]]));
}
