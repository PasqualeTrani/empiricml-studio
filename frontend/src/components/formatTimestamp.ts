/** Display metadata timestamps in UTC without changing their stored precision. */
export function formatTimestamp(value: string | null | undefined) {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00Z`
    : /(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
      ? value
      : `${value}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime())
    ? '—'
    : `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}
