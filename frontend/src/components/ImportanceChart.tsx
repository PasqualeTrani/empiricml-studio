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
  return (
    <div className="importance-chart" aria-hidden="true">
      {features.map((row) => (
        <div className="importance-chart-row" key={row.feature}>
          <span>{row.feature}</span>
          <div className="importance-track">
            {row.mean !== null && (
              <span
                className={
                  row.mean < 0 ? 'importance-bar negative' : 'importance-bar'
                }
                style={{
                  width: `${(Math.abs(row.mean) / maximum) * 50}%`,
                  left:
                    row.mean < 0
                      ? `${50 - (Math.abs(row.mean) / maximum) * 50}%`
                      : '50%',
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
