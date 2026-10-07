import { DescriptionField } from './DescriptionField';
import { NameField } from './NameField';
import { NumberField } from './NumberField';
import { FormError } from './FormError';
import { useModalFocus } from '../hooks/useModalFocus';
import { useState, useEffect, useRef } from 'react';
import { Laboratory, Experiment } from '../types/empiric';
import { X, TestTube2, Play, Wand2, Check } from 'lucide-react';

interface Props {
  isOpen: boolean;
  laboratory: Laboratory;
  onClose: () => void;
  onAddExperiment: (newExperiment: Experiment) => void;
}

const AVAILABLE_TRANSFORMERS = [
  // Scaling & Normalization
  {
    id: 'StandardScaler',
    name: 'StandardScaler',
    category: 'Scaling',
    desc: 'Standardizzazione z-score (media 0, varianza 1)',
  },
  {
    id: 'RobustScaler',
    name: 'RobustScaler',
    category: 'Scaling',
    desc: 'Scaling robusto con mediana e IQR contro outlier',
  },
  {
    id: 'MinMaxScaler',
    name: 'MinMaxScaler',
    category: 'Scaling',
    desc: "Normalizzazione lineare nell'intervallo [0, 1]",
  },
  {
    id: 'QuantileTransformer',
    name: 'QuantileTransformer',
    category: 'Scaling',
    desc: 'Mappatura non lineare a distribuzione uniforme/normale',
  },
  {
    id: 'PowerTransformer',
    name: 'PowerTransformer (Yeo-Johnson)',
    category: 'Scaling',
    desc: 'Trasformazione stabilizzante la varianza',
  },

  // Imputation
  {
    id: 'SimpleImputer',
    name: 'SimpleImputer (Mediana/Moda)',
    category: 'Imputazione',
    desc: 'Sostituzione valori mancanti con mediana o moda',
  },
  {
    id: 'KNNImputer',
    name: 'KNNImputer',
    category: 'Imputazione',
    desc: 'Imputazione basata sulla distanza euclidea dai k vicini',
  },
  {
    id: 'IterativeImputer',
    name: 'IterativeImputer (MICE)',
    category: 'Imputazione',
    desc: 'Imputazione multivariata sequenziale',
  },

  // Categorical Encoding
  {
    id: 'TargetEncoder',
    name: 'TargetEncoder',
    category: 'Encoding',
    desc: 'Codifica supervisionata rispetto al target con smoothing',
  },
  {
    id: 'OneHotEncoder',
    name: 'OneHotEncoder',
    category: 'Encoding',
    desc: 'Codifica binaria a colonna dummy per livello',
  },
  {
    id: 'OrdinalEncoder',
    name: 'OrdinalEncoder',
    category: 'Encoding',
    desc: 'Mappatura sequenziale intera per livelli ordinali',
  },
  {
    id: 'WOEEncoder',
    name: 'Weight of Evidence (WOE)',
    category: 'Encoding',
    desc: 'Trasformazione log-odds per credit risk modeling',
  },
  {
    id: 'CatBoostEncoder',
    name: 'CatBoostEncoder',
    category: 'Encoding',
    desc: 'Target encoding con ordinamento temporale causale',
  },

  // Outliers & Feature Engineering
  {
    id: 'Winsorizer',
    name: 'Winsorizer / OutlierClipper',
    category: 'Ingegneria Dati',
    desc: 'Clipping valori estremi ai percentili 1% e 99%',
  },
  {
    id: 'Log1pTransformer',
    name: 'Log1pTransformer',
    category: 'Ingegneria Dati',
    desc: 'Trasformazione logaritmica log(1 + x) per code lunghe',
  },
  {
    id: 'VarianceThreshold',
    name: 'VarianceThreshold',
    category: 'Selezione',
    desc: 'Rimozione feature a varianza quasi costante',
  },
  {
    id: 'SelectKBest',
    name: 'SelectKBest',
    category: 'Selezione',
    desc: 'Selezione k variabili a massima significatività statistica',
  },
  {
    id: 'PCA',
    name: 'PCA (Decomposizione)',
    category: 'Selezione',
    desc: 'Proiezione ortogonale sui componenti principali',
  },
];

export function CreateExperimentModal({
  isOpen,
  laboratory,
  onClose,
  onAddExperiment,
}: Props) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  // 1. Preprocessing (before the algorithm)
  const [selectedTransformers, setSelectedTransformers] = useState<string[]>([
    'RobustScaler',
    'SimpleImputer',
    'TargetEncoder',
  ]);

  // 2. Algorithm
  const [modelAlgorithm, setModelAlgorithm] = useState('XGBoost');

  // 3. Algorithm hyperparameters
  const [nEstimators, setNEstimators] = useState(300);
  const [learningRate, setLearningRate] = useState(0.05);
  const [maxDepth, setMaxDepth] = useState(6);
  const [regularization, setRegularization] = useState(1.0);

  const [errorMessage, setErrorMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setDescription('');
      setErrorMessage('');
    }
  }, [isOpen, onClose]);
  useModalFocus(isOpen, onClose, inputRef);

  if (!isOpen) return null;

  const toggleTransformer = (id: string) => {
    if (selectedTransformers.includes(id)) {
      setSelectedTransformers(selectedTransformers.filter((t) => t !== id));
    } else {
      setSelectedTransformers([...selectedTransformers, id]);
    }
  };

  const handleApplyPreset = (preset: 'standard' | 'tree' | 'none') => {
    const presets = {
      none: [],
      standard: ['SimpleImputer', 'StandardScaler', 'OneHotEncoder'],
      tree: ['TargetEncoder', 'Winsorizer'],
    };
    setSelectedTransformers(presets[preset]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const expName =
      name.trim() ||
      `${modelAlgorithm} Exp #${laboratory.experiments.length + 1}`;

    const error = experimentValidationError(nEstimators, learningRate);
    if (error) {
      setErrorMessage(error);
      return;
    }

    const isTreeBooster = ['XGBoost', 'LightGBM', 'CatBoost'].includes(
      modelAlgorithm,
    );
    const baseScore = Number(
      (
        0.875 +
        (isTreeBooster ? 0.012 : -0.025) +
        (Math.random() * 0.01 - 0.005)
      ).toFixed(4),
    );
    const std = Number((0.009 + Math.random() * 0.006).toFixed(4));
    const overfit = Number((0.8 + Math.random() * 2.5).toFixed(1));
    const tTrain = `${(4 + Math.random() * 10).toFixed(1)}s`;
    const tInf = `${(1.2 + Math.random() * 3.5).toFixed(1)}ms`;

    const newExperiment: Experiment = {
      id: `exp-${Date.now()}`,
      labId: laboratory.id,
      name: expName,
      description:
        description.trim() ||
        `Configurazione ${modelAlgorithm} con pipeline di preprocessing empirica.`,
      score: baseScore,
      stdScore: std,
      overfittingPercent: overfit,
      avgTrainingTime: tTrain,
      avgInferenceTime: tInf,
      status: 'completed',
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      modelAlgorithm,
      preprocessing: selectedTransformers,
      hyperparameters: {
        n_estimators: nEstimators,
        learning_rate: learningRate,
        max_depth: maxDepth,
        reg_lambda: regularization,
      },
    };

    onAddExperiment(newExperiment);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-exp-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)]">
              <TestTube2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="create-exp-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Nuovo Esperimento
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-mono">
                Laboratorio:{' '}
                <span className="text-[var(--accent-primary)] font-semibold">
                  {laboratory.name}
                </span>
              </p>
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

        <FormError
          message={errorMessage}
          className="p-3 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-fg)]/20 text-[var(--status-danger-fg)] flex items-start gap-2 text-xs"
        />

        <form onSubmit={handleSubmit} className="space-y-4">
          <NameField
            id="exp-name"
            label="Nome Esperimento"
            inputRef={inputRef}
            placeholder="es. XGBoost con RobustScaler e TargetEncoding (lascia vuoto per generare)"
            value={name}
            onChange={(value) => {
              setName(value);
              if (errorMessage) setErrorMessage('');
            }}
          />

          <DescriptionField
            label="Descrizione Ipotesi"
            id="exp-desc"
            rows={2}
            placeholder="Spiega l'ipotesi o la variazione metodologica testata..."
            value={description}
            onChange={setDescription}
            className="w-full px-3.5 py-2.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors leading-relaxed"
          />

          {/* 1. PREPROCESSING (before the algorithm) */}
          <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
            <ExperimentPreprocessing
              selectedTransformers={selectedTransformers}
            />

            <p className="text-[11px] text-[var(--text-muted)]">
              Seleziona le trasformazioni da applicare prima dell'addestramento
              e della valutazione:
            </p>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-[11px] text-[var(--text-muted)] font-mono mr-1">
                Preset rapidi:
              </span>
              <button
                type="button"
                onClick={() => handleApplyPreset('standard')}
                className="min-h-[32px] px-2.5 py-1 text-[11px] font-mono rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                Standard Tabular
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('tree')}
                className="min-h-[32px] px-2.5 py-1 text-[11px] font-mono rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                Tree Optimized
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('none')}
                className="min-h-[32px] px-2.5 py-1 text-[11px] font-mono rounded-md bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-muted)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                Nessuno (Raw)
              </button>
            </div>

            {/* Transformers Grid */}
            <TransformerChoices
              selectedTransformers={selectedTransformers}
              toggleTransformer={toggleTransformer}
            />
          </div>

          {/* 2. ALGORITMO */}
          <div>
            <label
              htmlFor="exp-algorithm"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Algoritmo di Apprendimento
            </label>
            <select
              id="exp-algorithm"
              value={modelAlgorithm}
              onChange={(e) => setModelAlgorithm(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] rounded-lg text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] font-semibold"
            >
              <option value="XGBoost">
                XGBoost (Extreme Gradient Boosting)
              </option>
              <option value="LightGBM">
                LightGBM (Light Gradient Boosting Machine)
              </option>
              <option value="CatBoost">CatBoost (Categorical Boosting)</option>
              <option value="RandomForest">
                Random Forest (Ensemble Bagging)
              </option>
              <option value="LogisticRegression">
                Logistic Regression (Linear Regularized)
              </option>
              <option value="GradientBoosting">
                Gradient Boosting (scikit-learn)
              </option>
              <option value="MLPClassifier">
                MLP (Multi-Layer Perceptron Neural Net)
              </option>
              <option value="DecisionTree">
                Decision Tree (Cart Baseline)
              </option>
            </select>
          </div>

          {/* 3. IPERPARAMETRI ALGORITMO */}
          <ExperimentParameters
            nEstimators={nEstimators}
            setNEstimators={setNEstimators}
            learningRate={learningRate}
            setLearningRate={setLearningRate}
            maxDepth={maxDepth}
            setMaxDepth={setMaxDepth}
            regularization={regularization}
            setRegularization={setRegularization}
          />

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
              className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-95 rounded-lg transition-all shadow-sm flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Lancia Esperimento</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ExperimentPreprocessing({
  selectedTransformers,
}: {
  selectedTransformers: string[];
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)] uppercase tracking-wider font-mono">
        <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span>1. Preprocessing (Pipeline)</span>
      </div>
      <span className="text-[11px] text-[var(--text-muted)] font-mono">
        {selectedTransformers.length} trasformazioni
      </span>
    </div>
  );
}

function ExperimentParameters({
  nEstimators,
  setNEstimators,
  learningRate,
  setLearningRate,
  maxDepth,
  setMaxDepth,
  regularization,
  setRegularization,
}: {
  nEstimators: number;
  setNEstimators: (value: number) => void;
  learningRate: number;
  setLearningRate: (value: number) => void;
  maxDepth: number;
  setMaxDepth: (value: number) => void;
  regularization: number;
  setRegularization: (value: number) => void;
}) {
  return (
    <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
      <div className="text-xs font-semibold text-[var(--accent-primary)]">
        Iperparametri Algoritmo
      </div>

      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label="N. Estimatori / Iterazioni"
          id="param-n-estimators"
          min="10"
          max="5000"
          value={nEstimators}
          onChange={setNEstimators}
        />

        <NumberField
          label="Learning Rate (η)"
          id="param-lr"
          step="0.01"
          min="0.001"
          max="1.0"
          value={learningRate}
          onChange={setLearningRate}
        />

        <NumberField
          label="Max Depth (Profondità)"
          id="param-depth"
          min="1"
          max="30"
          value={maxDepth}
          onChange={setMaxDepth}
        />

        <NumberField
          label="Regolarizzazione L2 (Lambda)"
          id="param-reg"
          step="0.1"
          min="0"
          value={regularization}
          onChange={setRegularization}
        />
      </div>
    </div>
  );
}

function TransformerChoices({
  selectedTransformers,
  toggleTransformer,
}: {
  selectedTransformers: string[];
  toggleTransformer: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
      {AVAILABLE_TRANSFORMERS.map((tf) => {
        const isSelected = selectedTransformers.includes(tf.id);
        return (
          <button
            type="button"
            key={tf.id}
            onClick={() => toggleTransformer(tf.id)}
            className={`min-h-[44px] p-2.5 rounded-lg border text-left text-xs transition-colors flex items-start justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
              isSelected
                ? 'bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
            }`}
            aria-pressed={isSelected}
          >
            <div className="pr-1 min-w-0">
              <div className="font-semibold truncate text-[var(--text-primary)]">
                {tf.name}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] truncate">
                {tf.desc}
              </div>
            </div>
            <div
              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                isSelected
                  ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                  : 'border-[var(--border-strong)] bg-transparent'
              }`}
            >
              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function experimentValidationError(nEstimators: number, learningRate: number) {
  if (nEstimators <= 0 || isNaN(nEstimators))
    return 'Il numero di estimatori deve essere un valore positivo.';
  if (learningRate <= 0 || learningRate > 1 || isNaN(learningRate))
    return 'Il learning rate deve essere compreso tra 0 e 1 (es. 0.05).';
  return '';
}
