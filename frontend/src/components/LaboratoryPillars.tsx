import { Database, GitCompare, BarChart3, Scale } from 'lucide-react';
import { Laboratory } from '../types/empiric';

export const cardPillars = {
  grid: 'grid grid-cols-2 gap-2.5 pt-1 text-xs',
  card: 'p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]',
  title:
    'text-[10px] text-[var(--text-muted)] uppercase font-mono font-medium flex items-center gap-1',
  icon: 'w-3 h-3 text-[var(--accent-primary)]',
  value:
    'font-mono text-[var(--text-primary)] truncate mt-1 text-[11px] font-semibold',
  metricValue:
    'font-mono text-[var(--accent-primary)] font-semibold truncate mt-1 text-[11px]',
  detail: 'text-[10px] text-[var(--text-muted)] font-mono',
  target: 'font-medium text-[var(--text-secondary)]',
  titles: ['DATASET', 'Validazione', 'Metriche', 'Comparazione'],
  metricSuffix: 'metriche',
};
export const overviewPillars: typeof cardPillars = {
  grid: 'grid grid-cols-2 sm:grid-cols-4 gap-3',
  card: 'p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xs',
  title:
    'text-[10px] text-[var(--text-muted)] uppercase font-mono font-medium flex items-center gap-1.5',
  icon: 'w-3.5 h-3.5 text-[var(--accent-primary)]',
  value: 'font-mono text-[var(--text-primary)] text-xs font-bold truncate mt-1',
  metricValue:
    'font-mono text-[var(--accent-primary)] text-xs font-bold truncate mt-1',
  detail: 'text-[11px] text-[var(--text-muted)] font-mono mt-0.5',
  target: 'text-[var(--accent-primary)] font-semibold',
  titles: cardPillars.titles,
  metricSuffix: 'metriche monitorate',
};

export function LaboratoryPillars({
  laboratory: lab,
  presentation: style,
}: {
  laboratory: Laboratory;
  presentation: typeof cardPillars;
}) {
  const comparisonDetail =
    lab.comparisonMode === 'threshold' && lab.thresholdPercent != null
      ? `Soglia percentuale: ${new Intl.NumberFormat('it-IT', { maximumFractionDigits: 20 }).format(lab.thresholdPercent)}%`
      : lab.comparisonDetail;
  const items = [
    {
      icon: Database,
      value: lab.datasetName,
      detail: (
        <>
          Target: <span className={style.target}>{lab.targetVariable}</span>
        </>
      ),
      detailClass: `${style.detail} truncate`,
      valueClass: style.value,
    },
    {
      icon: GitCompare,
      value: lab.validationMethod,
      detail: <>{lab.partitionCount ?? lab.cvFolds} partizioni</>,
      detailClass: style.detail,
      valueClass: style.value,
    },
    {
      icon: BarChart3,
      value: lab.metrics.join(', '),
      detail: (
        <>
          {lab.metrics.length}{' '}
          {lab.metrics.length === 1
            ? style.metricSuffix
                .replace('metriche', 'metrica')
                .replace('monitorate', 'monitorata')
            : style.metricSuffix}
        </>
      ),
      detailClass: style.detail,
      valueClass: style.metricValue,
    },
    {
      icon: Scale,
      value: lab.comparisonMode === 'statistical' ? 'Statistica' : 'Soglia %',
      detail: comparisonDetail,
      detailClass: `${style.detail} truncate`,
      valueClass: style.value,
      title: comparisonDetail,
    },
  ];
  return (
    <div className={`laboratory-pillars ${style.grid}`}>
      {items.map((item, index) => (
        <div
          key={style.titles[index]}
          className={`laboratory-pillar ${style.card}`}
        >
          <span className="pillar-icon">
            <item.icon aria-hidden="true" />
          </span>
          <div className="pillar-copy">
            <div className={style.title}>{style.titles[index]}</div>
            <div className={item.valueClass}>{item.value}</div>
            <div className={item.detailClass} title={item.title}>
              {item.detail}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
