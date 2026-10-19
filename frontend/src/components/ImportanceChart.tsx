import { ImportanceFeature } from '../types/empiric';

export const importanceLabel = (value: number | null) =>
  value === null ? 'Non definito' : `${value.toFixed(3)}%`;

export function ImportanceChart({
  features,
}: {
  features: ImportanceFeature[];
}) {
  const maximum = Math.max(
    1,
    ...features.map((row) => Math.abs(row.mean ?? 0)),
  );
  const divergent = features.some((row) => row.mean !== null && row.mean < 0);
  const origin = divergent ? 50 : 0;
  const scale = divergent ? 50 : 100;
  return (
    <div className="importance-chart" aria-hidden="true">
      {features.map((row) => (
        <div className="importance-chart-row" key={row.feature}>
          <span>{row.feature}</span>
          <div className={`importance-track${divergent ? ' divergent' : ''}`}>
            {row.mean !== null && (
              <span
                className={
                  row.mean < 0 ? 'importance-bar negative' : 'importance-bar'
                }
                style={{
                  width: `${(Math.abs(row.mean) / maximum) * scale}%`,
                  left:
                    row.mean < 0
                      ? `${origin - (Math.abs(row.mean) / maximum) * scale}%`
                      : `${origin}%`,
                }}
              />
            )}
          </div>
          <span>{importanceLabel(row.mean)}</span>
        </div>
      ))}
    </div>
  );
}
