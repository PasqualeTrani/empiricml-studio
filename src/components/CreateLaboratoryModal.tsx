import { DescriptionField } from './DescriptionField';
import { NameField } from './NameField';
import { FormError } from './FormError';
import { useModalFocus } from '../hooks/useModalFocus';
import { useState, useEffect, useRef } from 'react';
import {
  Laboratory,
  ValidationMethodType,
  ComparisonMode,
  Experiment,
} from '../types/empiric';
import {
  X,
  FlaskConical,
  Database,
  GitCompare,
  BarChart3,
  Scale,
  Check,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  projectId: string;
  projectName: string;
  onClose: () => void;
  onCreateLab: (newLab: Laboratory) => void;
}

const COMMON_METRICS = [
  'ROC-AUC',
  'F1-Score',
  'Brier Score',
  'Accuracy',
  'Balanced Accuracy',
  'Log-Loss',
  'Precision',
  'Recall',
  'MCC',
  'RMSE',
  'MAE',
  'R2',
];

export function CreateLaboratoryModal({
  isOpen,
  projectId,
  projectName,
  onClose,
  onCreateLab,
}: Props) {
  // 1. DATASET
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [datasetName, setDatasetName] = useState('lending_club_data.parquet');
  const [targetVariable, setTargetVariable] = useState('is_default');

  // 2. Validation method
  const [validationMethod, setValidationMethod] =
    useState<ValidationMethodType>('StratifiedKFold');
  const [cvFolds, setCvFolds] = useState(10);
  const [randomSeed] = useState(42);

  // 3. Metrics
  const [metrics, setMetrics] = useState<string[]>([
    'ROC-AUC',
    'F1-Score',
    'Brier Score',
    'Accuracy',
  ]);

  // 4. Comparison
  const [comparisonMode, setComparisonMode] =
    useState<ComparisonMode>('statistical');
  const [statisticalTest, setStatisticalTest] = useState(
    'Wilcoxon Signed-Rank Test (α=0.05)',
  );
  const [thresholdPercent, setThresholdPercent] = useState(2.0);

  const [errorMessage, setErrorMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setErrorMessage('');
    }
  }, [isOpen, onClose]);
  useModalFocus(isOpen, onClose, inputRef);

  if (!isOpen) return null;

  const toggleMetric = (metric: string) =>
    toggleLaboratoryMetric({ metrics, setMetrics, setErrorMessage }, metric);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const error = laboratoryValidationError({
      name,
      datasetName,
      targetVariable,
      metrics,
    });
    if (error) {
      setErrorMessage(error);
      return;
    }

    const comparisonDetail =
      comparisonMode === 'statistical'
        ? statisticalTest
        : `Threshold Percentuale (≥ ${thresholdPercent}%)`;

    // Realistic baseline experiments
    const starterModels = [
      {
        name: 'XGBoost Hist Classifier',
        desc: 'Gradient boosting con alberi istogrammati e regolarizzazione L2.',
        score: 0.8924,
        std: 0.0112,
        overfit: 1.6,
        tTrain: '7.8s',
        tInf: '2.4ms',
        algo: 'XGBoost',
      },
      {
        name: 'LightGBM GOSS Mode',
        desc: 'Boosting foglia per foglia con campionamento unilaterale dei gradienti.',
        score: 0.8891,
        std: 0.0128,
        overfit: 2.1,
        tTrain: '3.4s',
        tInf: '1.2ms',
        algo: 'LightGBM',
      },
      {
        name: 'CatBoost Ordered Boost',
        desc: 'Ordered boosting per il controllo della varianza empirica.',
        score: 0.8865,
        std: 0.0094,
        overfit: 0.9,
        tTrain: '16.5s',
        tInf: '4.8ms',
        algo: 'CatBoost',
      },
      {
        name: 'Random Forest 200 Trees',
        desc: 'Bagging di alberi decisionali profondi con campionamento bilanciato.',
        score: 0.8542,
        std: 0.0165,
        overfit: 4.8,
        tTrain: '9.2s',
        tInf: '6.1ms',
        algo: 'RandomForest',
      },
      {
        name: 'Logistic Regression ElasticNet',
        desc: 'Modello lineare con penalizzazione congiunta L1/L2.',
        score: 0.812,
        std: 0.0215,
        overfit: 0.3,
        tTrain: '1.1s',
        tInf: '0.4ms',
        algo: 'LogisticRegression',
      },
    ];

    const labId = `lab-${Date.now()}`;
    const initialExperiments: Experiment[] = starterModels.map((m, idx) => ({
      id: `exp-${Date.now()}-${idx}`,
      labId,
      name: m.name,
      description: m.desc,
      score: m.score,
      stdScore: m.std,
      overfittingPercent: m.overfit,
      avgTrainingTime: m.tTrain,
      avgInferenceTime: m.tInf,
      status: 'completed',
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      modelAlgorithm: m.algo,
    }));

    const newLab: Laboratory = {
      id: labId,
      projectId,
      name: name.trim(),
      description: description.trim(),
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString().split('T')[0],
      datasetName: datasetName.trim(),
      targetVariable: targetVariable.trim(),
      validationMethod,
      cvFolds: Number(cvFolds),
      randomSeed: Number(randomSeed),
      metrics,
      comparisonMode,
      comparisonDetail,
      thresholdPercent:
        comparisonMode === 'threshold' ? thresholdPercent : undefined,
      experiments: initialExperiments,
    };

    onCreateLab(newLab);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-lab-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-2xl bg-[var(--bg-surface-elevated)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)]">
              <FlaskConical className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="create-lab-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Nuovo Laboratorio
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Definisci le 4 caratteristiche metodologiche per il progetto{' '}
                <span className="font-semibold text-[var(--text-secondary)]">
                  {projectName}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            aria-label="Chiudi modale"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error message */}
        <FormError
          message={errorMessage}
          className="p-3 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-fg)]/20 text-[var(--status-danger-fg)] flex items-start gap-2 text-xs"
        />

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* General information */}
          <div className="space-y-3">
            <NameField
              id="lab-name"
              label="Nome del Laboratorio"
              required
              inputRef={inputRef}
              placeholder="es. Benchmark Architetture Boosting vs Lineari"
              value={name}
              onChange={(value) => {
                setName(value);
                if (errorMessage) setErrorMessage('');
              }}
            />

            <DescriptionField
              label="Descrizione"
              id="lab-desc"
              rows={2}
              placeholder="Descrizione sintetica del benchmark o ipotesi scientifica..."
              value={description}
              onChange={setDescription}
              className="w-full px-3.5 py-2.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors leading-relaxed"
            />
          </div>

          {/* 1. DATASET */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)] uppercase tracking-wider font-mono">
              <Database className="w-4 h-4" aria-hidden="true" />
              <span>1. DATASET</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="lab-dataset"
                  className="block text-[11px] text-[var(--text-muted)] mb-1"
                >
                  Nome File / Tabella Dataset{' '}
                  <span className="text-[var(--status-danger-fg)]">*</span>
                </label>
                <input
                  id="lab-dataset"
                  type="text"
                  required
                  value={datasetName}
                  onChange={(e) => setDatasetName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="lab-target"
                  className="block text-[11px] text-[var(--text-muted)] mb-1"
                >
                  Variabile Target (y){' '}
                  <span className="text-[var(--status-danger-fg)]">*</span>
                </label>
                <input
                  id="lab-target"
                  type="text"
                  required
                  placeholder="es. is_default, churn, risk_class"
                  value={targetVariable}
                  onChange={(e) => setTargetVariable(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-strong)] rounded-lg text-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          {/* 2. Validation method */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)] uppercase tracking-wider font-mono">
              <GitCompare className="w-4 h-4" aria-hidden="true" />
              <span>2. Metodo di Validazione</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="lab-validation"
                  className="block text-[11px] text-[var(--text-muted)] mb-1"
                >
                  Tipologia di Cross Validation
                </label>
                <select
                  id="lab-validation"
                  value={validationMethod}
                  onChange={(e) =>
                    setValidationMethod(e.target.value as ValidationMethodType)
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-medium"
                >
                  <option value="StratifiedKFold">
                    StratifiedKFold (Stratificata per classi)
                  </option>
                  <option value="KFold">KFold (Standard)</option>
                  <option value="GroupKFold">
                    GroupKFold (Raggruppata per soggetti/cluster)
                  </option>
                  <option value="RepeatedKFold">
                    RepeatedKFold (Ripetuta)
                  </option>
                  <option value="TimeSeriesSplit">
                    TimeSeriesSplit (Temporale sequenziale)
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="lab-folds"
                  className="block text-[11px] text-[var(--text-muted)] mb-1"
                >
                  Numero Fold (K)
                </label>
                <select
                  id="lab-folds"
                  value={cvFolds}
                  onChange={(e) => setCvFolds(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-mono"
                >
                  <option value={5}>5 Fold</option>
                  <option value={10}>10 Fold</option>
                  <option value={15}>15 Fold</option>
                  <option value={20}>20 Fold</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3. Metriche */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)] uppercase tracking-wider font-mono">
                <BarChart3 className="w-4 h-4" aria-hidden="true" />
                <span>3. Metriche</span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)] font-mono">
                {metrics.length} selezionate
              </span>
            </div>

            <LaboratoryMetrics metrics={metrics} toggleMetric={toggleMetric} />
          </div>

          {/* 4. Comparazione */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)] uppercase tracking-wider font-mono">
              <Scale className="w-4 h-4" aria-hidden="true" />
              <span>4. Comparazione</span>
            </div>

            <LaboratoryComparison
              setComparisonMode={setComparisonMode}
              comparisonMode={comparisonMode}
              statisticalTest={statisticalTest}
              setStatisticalTest={setStatisticalTest}
              thresholdPercent={thresholdPercent}
              setThresholdPercent={setThresholdPercent}
            />
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-95 rounded-lg transition-all shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Crea Laboratorio
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function LaboratoryMetrics({
  metrics,
  toggleMetric,
}: {
  metrics: string[];
  toggleMetric: (mName: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {COMMON_METRICS.map((m) => {
        const isChecked = metrics.includes(m);
        return (
          <button
            type="button"
            key={m}
            onClick={() => toggleMetric(m)}
            className={`min-h-[40px] p-2 rounded-lg border text-left text-xs transition-colors flex items-center justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
              isChecked
                ? 'bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-primary)] font-semibold'
                : 'bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
            }`}
            aria-pressed={isChecked}
          >
            <span className="truncate">{m}</span>
            <div
              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ml-1.5 ${
                isChecked
                  ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                  : 'border-[var(--border-strong)] bg-transparent'
              }`}
            >
              {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function LaboratoryComparison({
  setComparisonMode,
  comparisonMode,
  statisticalTest,
  setStatisticalTest,
  thresholdPercent,
  setThresholdPercent,
}: {
  setComparisonMode: (value: ComparisonMode) => void;
  comparisonMode: ComparisonMode;
  statisticalTest: string;
  setStatisticalTest: (value: string) => void;
  thresholdPercent: number;
  setThresholdPercent: (value: number) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
          Modalità di Comparazione
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setComparisonMode('statistical')}
            className={`flex-1 min-h-[40px] py-2 text-xs rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
              comparisonMode === 'statistical'
                ? 'bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-primary)] font-semibold'
                : 'bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            Statistica
          </button>
          <button
            type="button"
            onClick={() => setComparisonMode('threshold')}
            className={`flex-1 min-h-[40px] py-2 text-xs rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
              comparisonMode === 'threshold'
                ? 'bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-primary)] font-semibold'
                : 'bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            Soglia Percentuale
          </button>
        </div>
      </div>

      {comparisonMode === 'statistical' ? (
        <div>
          <label
            htmlFor="lab-stat-test"
            className="block text-[11px] text-[var(--text-muted)] mb-1"
          >
            Test Statistico
          </label>
          <select
            id="lab-stat-test"
            value={statisticalTest}
            onChange={(e) => setStatisticalTest(e.target.value)}
            className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <option value="Wilcoxon Signed-Rank Test (α=0.05)">
              Wilcoxon Signed-Rank Test (α=0.05)
            </option>
            <option value="Friedman Test + Nemenyi CD">
              Friedman Test + Nemenyi CD
            </option>
            <option value="Paired Student t-test (α=0.05)">
              Paired Student t-test (α=0.05)
            </option>
            <option value="Intervalli di Confidenza 95%">
              Intervalli di Confidenza 95%
            </option>
          </select>
        </div>
      ) : (
        <div>
          <label
            htmlFor="lab-threshold"
            className="block text-[11px] text-[var(--text-muted)] mb-1"
          >
            Soglia Minima di Miglioramento (%)
          </label>
          <div className="flex items-center gap-2">
            <input
              id="lab-threshold"
              type="number"
              step="0.5"
              value={thresholdPercent}
              onChange={(e) => setThresholdPercent(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-mono"
            />
            <span className="text-xs text-[var(--text-muted)] font-mono">
              %
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function toggleLaboratoryMetric(
  {
    metrics,
    setMetrics,
    setErrorMessage,
  }: {
    metrics: string[];
    setMetrics: (metrics: string[]) => void;
    setErrorMessage: (message: string) => void;
  },
  mName: string,
) {
  if (metrics.includes(mName)) {
    if (metrics.length > 1) {
      setMetrics(metrics.filter((m) => m !== mName));
    } else {
      setErrorMessage(
        'È necessario selezionare almeno una metrica di valutazione.',
      );
    }
  } else {
    setMetrics([...metrics, mName]);
    setErrorMessage('');
  }
}

function laboratoryValidationError({
  name,
  datasetName,
  targetVariable,
  metrics,
}: {
  name: string;
  datasetName: string;
  targetVariable: string;
  metrics: string[];
}) {
  if (!name.trim())
    return 'Il nome del laboratorio è obbligatorio. Inserisci un titolo identificativo.';
  if (!datasetName.trim()) return 'Il nome del file dataset è obbligatorio.';
  if (!targetVariable.trim())
    return 'La variabile target da prevedere è obbligatoria.';
  if (metrics.length === 0)
    return 'Seleziona almeno una metrica per valutare i modelli.';
  return '';
}
