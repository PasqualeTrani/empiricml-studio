import { Database, Cloud, Layers, Boxes, Folder } from 'lucide-react';

const map: Record<
  string,
  { icon: typeof Database; color: string; bg: string }
> = {
  postgresql: { icon: Database, color: 'text-sky-300', bg: 'bg-sky-500/10' },
  postgres: { icon: Database, color: 'text-sky-300', bg: 'bg-sky-500/10' },
  sql: { icon: Database, color: 'text-sky-300', bg: 'bg-sky-500/10' },
  sqlite: { icon: Database, color: 'text-teal-300', bg: 'bg-teal-500/10' },
  redshift: { icon: Database, color: 'text-rose-300', bg: 'bg-rose-500/10' },
  mysql: { icon: Database, color: 'text-amber-300', bg: 'bg-amber-500/10' },
  s3: { icon: Cloud, color: 'text-orange-300', bg: 'bg-orange-500/10' },
  bigquery: { icon: Layers, color: 'text-indigo-300', bg: 'bg-indigo-500/10' },
  snowflake: { icon: Boxes, color: 'text-cyan-300', bg: 'bg-cyan-500/10' },
  databricks: { icon: Layers, color: 'text-rose-300', bg: 'bg-rose-500/10' },
  local: { icon: Folder, color: 'text-teal-300', bg: 'bg-teal-500/10' },
};

const fallback = {
  icon: Database,
  color: 'text-sky-300',
  bg: 'bg-sky-500/10',
};

export function ConnectionIcon({
  type,
  size = 18,
}: {
  type: string;
  size?: number;
}) {
  const c = map[type.toLowerCase()] || fallback;
  const Icon = c.icon;
  return (
    <div
      className={`flex items-center justify-center w-10 h-10 rounded-lg shrink-0 ${c.bg}`}
    >
      <Icon size={size} className={c.color} />
    </div>
  );
}
