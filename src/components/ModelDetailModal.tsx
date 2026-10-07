import { ExperimentStatus } from './ExperimentStatus';
import { useEffect } from 'react';
import { Experiment, Laboratory } from '../types/empiric';
import { X, TestTube2, Wand2, Sliders } from 'lucide-react';

interface Props {
  experiment: Experiment | null;
  laboratory: Laboratory | null;
  onClose: () => void;
}

export function ModelDetailModal({ experiment, onClose }: Props) {
  useEffect(() => {
    if (experiment) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [experiment, onClose]);

  if (!experiment) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="experiment-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto space-y-5">
        {/* Header with TestTube2 icon */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)]">
              <TestTube2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="experiment-detail-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                {experiment.name}
              </h2>
              <div className="text-xs text-[var(--text-muted)] font-mono flex items-center gap-2 mt-0.5">
                <span>{experiment.modelAlgorithm || 'Modello'}</span>
                <span aria-hidden="true">·</span>
                <span>{experiment.timestamp}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            aria-label="Chiudi finestra modale"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status & Description */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">
              Stato esecuzione:
            </span>
            <ExperimentStatus
              status={experiment.status}
              className="text-[11px] font-medium px-2.5 py-0.5 rounded-md inline-flex items-center gap-1.5"
              completedLabel="Completato con successo"
              runningLabel="In corso di calcolo"
            />
          </div>

          {experiment.description && (
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed bg-[var(--bg-subtle)] p-3 rounded-lg border border-[var(--border-subtle)]">
              {experiment.description}
            </p>
          )}
        </div>

        {/* Variables & Metrics Grid */}
        <div>
          <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2 font-mono">
            Metriche di Rendimento
          </h3>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">
                Score Primario
              </div>
              <div className="text-lg font-mono font-bold text-[var(--accent-primary)] tabular-nums mt-0.5">
                {experiment.score.toFixed(4)}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                Deviazione STD: {experiment.stdScore.toFixed(4)}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">
                % Scostamento Overfitting
              </div>
              <div className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                +{experiment.overfittingPercent.toFixed(1)}%
              </div>
              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                Train vs Test Delta
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">
                Tempo Medio Training
              </div>
              <div className="text-base font-mono font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                {experiment.avgTrainingTime}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                Tempo su K-fold
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">
                Tempo Medio Inferenza
              </div>
              <div className="text-base font-mono font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                {experiment.avgInferenceTime}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                Latenza per record
              </div>
            </div>
          </div>
        </div>

        {/* Preprocessing (if specified) */}
        {experiment.preprocessing && experiment.preprocessing.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Wand2
                className="w-3.5 h-3.5 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <span>Pipeline di Preprocessing Applicata</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {experiment.preprocessing.map((prep) => (
                <span
                  key={prep}
                  className="px-2.5 py-1 text-xs rounded-md bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-primary)] font-mono font-medium"
                >
                  {prep}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Hyperparameters */}
        {experiment.hyperparameters &&
          Object.keys(experiment.hyperparameters).length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Sliders
                  className="w-3.5 h-3.5 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <span>Iperparametri Algoritmo</span>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] overflow-hidden">
                <table
                  className="w-full text-left text-xs font-mono"
                  aria-label="Iperparametri del modello"
                >
                  <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] border-b border-[var(--border-subtle)] text-[11px]">
                    <tr>
                      <th scope="col" className="py-2 px-3 font-semibold">
                        Parametro
                      </th>
                      <th
                        scope="col"
                        className="py-2 px-3 text-right font-semibold"
                      >
                        Valore
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {Object.entries(experiment.hyperparameters).map(
                      ([key, val]) => (
                        <tr
                          key={key}
                          className="hover:bg-[var(--bg-subtle)] transition-colors"
                        >
                          <td className="py-2 px-3 text-[var(--accent-primary)] font-medium">
                            {key}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--text-primary)] tabular-nums">
                            {String(val)}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        {/* Footer with 44px close button */}
        <div className="pt-3 border-t border-[var(--border-subtle)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors cursor-pointer border border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            Chiudi finestra
          </button>
        </div>
      </div>
    </div>
  );
}
