import { lazy, Suspense } from 'react';
import type { ChartAsset } from './chartTypes';

const LegacyChartView = lazy(() =>
  import('./LegacyChartView').then((module) => ({
    default: module.LegacyChartView,
  })),
);
const SnapshotTable = lazy(() => import('./SnapshotTable'));

export function ChartView({
  asset,
  notebookId = '',
  eager = false,
  onImageLoad,
  onImageError,
}: {
  asset: ChartAsset;
  notebookId?: string;
  eager?: boolean;
  onImageLoad?: () => void;
  onImageError?: () => void;
}) {
  if (asset.formatVersion !== 2)
    return (
      <Suspense fallback={<p>Caricamento grafico…</p>}>
        <LegacyChartView asset={asset} />
      </Suspense>
    );
  const description = `${asset.chart.title} · ${asset.snapshot.observations ?? asset.snapshot.rowCount ?? 0} valori · ${asset.generatedAt}`;
  return (
    <div className="chart-view">
      <h3>{asset.chart.title || 'Grafico'}</h3>
      {asset.snapshot.missing > 0 && (
        <p role="status">
          Valori mancanti o non finiti: {asset.snapshot.missing}.
        </p>
      )}
      {asset.snapshot.type === 'png' ? (
        <img
          className="chart-image"
          src={`/api/v1/diagrams/${notebookId}/charts/${asset.id}/image`}
          alt={description}
          aria-label={description}
          width={1600}
          height={1000}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={onImageLoad}
          onError={onImageError}
        />
      ) : (
        <Suspense fallback={<p>Caricamento tabella…</p>}>
          <SnapshotTable notebookId={notebookId} asset={asset} />
        </Suspense>
      )}
    </div>
  );
}
