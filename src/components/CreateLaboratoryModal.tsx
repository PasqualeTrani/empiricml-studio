import { useModalFocus } from '../hooks/useModalFocus';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { Catalog, Dataset, Laboratory } from '../types/empiric';
import { ComparisonFields } from './ComparisonFields';
import { ValidationFields } from './ValidationFields';

interface Props {
  isOpen: boolean;
  projectId: string;
  projectName: string;
  onClose: () => void;
  onCreateLab: (lab: Laboratory) => void;
}
export function CreateLaboratoryModal({
  isOpen,
  projectId,
  onClose,
  onCreateLab,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  useModalFocus(isOpen, onClose, inputRef);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [datasetId, setDatasetId] = useState('');
  const [target, setTarget] = useState('');
  const [problem, setProblem] = useState('binary');
  const [validation, setValidation] = useState('StratifiedKFold');
  const [metrics, setMetrics] = useState<string[]>([]);
  const [separator, setSeparator] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [windows, setWindows] = useState('[]');
  const dataset = datasets.find((d) => d.id === datasetId);
  useEffect(() => {
    if (isOpen)
      Promise.all([api<Dataset[]>('/datasets'), api<Catalog>('/catalogs')])
        .then(([d, c]) => {
          setDatasets((current) => mergeDatasets(d, current));
          setCatalog(c);
        })
        .catch((e) => setError(String(e)));
  }, [isOpen]);
  if (!isOpen) return null;
  const upload = async (file: File) => {
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      appendSeparator(form, separator);
      const saved = await api<Dataset>('/datasets', {
        method: 'POST',
        body: form,
      });
      setDatasets([...datasets, saved]);
      setDatasetId(saved.id);
      setTarget('');
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create laboratory"
      className="editor-overlay"
    >
      <form
        className="editor-panel"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          const data = new FormData(e.currentTarget);
          try {
            const lab = await post<Laboratory>(
              `/projects/${projectId}/laboratories`,
              {
                name: data.get('name'),
                description: data.get('description'),
                datasetId,
                targetVariable: target,
                problem,
                validationMethod: validation,
                cvFolds: Number(data.get('folds')),
                randomSeed: Number(data.get('seed')),
                ...optionalProtocolFields(data),
                windows: JSON.parse(windows),
                metrics,
                comparisonMode: data.get('comparison'),
                thresholdPercent: Number(data.get('threshold')),
                alpha: Number(data.get('alpha')),
                permutations: Number(data.get('permutations')),
                allowedWorseFolds: Number(data.get('worseFolds')),
              },
            );
            onCreateLab(lab);
            onClose();
          } catch (err) {
            setError(String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>Create laboratory</h2>
        <p>
          The dataset and evaluation protocol are immutable. Model features
          belong to each experiment.
        </p>
        {error && <p role="alert">{error}</p>}
        <label>
          Laboratory name
          <input ref={inputRef} name="name" required minLength={3} />
        </label>
        <label>
          Description
          <textarea name="description" />
        </label>
        <label>
          CSV separator (empty: detect automatically)
          <input
            maxLength={1}
            value={separator}
            onChange={(e) => setSeparator(e.target.value)}
          />
        </label>
        <label>
          Upload CSV or Parquet
          <input
            type="file"
            accept=".csv,.parquet"
            disabled={busy}
            onChange={(e) => {
              void uploadSelectedFile(e.target.files, upload);
            }}
          />
        </label>
        <label>
          Dataset
          <select
            aria-label="Dataset"
            required
            value={datasetId}
            onChange={(e) => {
              setDatasetId(e.target.value);
              setTarget('');
            }}
          >
            <option value="">Choose a dataset</option>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.rows} rows)
              </option>
            ))}
          </select>
        </label>
        <DatasetPreview dataset={dataset} />
        <label>
          Target
          <select
            aria-label="Target"
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Choose target</option>
            {dataset?.columns.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          Problem
          <select
            aria-label="Problem"
            value={problem}
            onChange={(e) => {
              setProblem(e.target.value);
              setMetrics([]);
              setValidation('KFold');
            }}
          >
            <option value="binary">Binary classification</option>
            <option value="regression">Regression</option>
          </select>
        </label>
        <ValidationFields
          validation={validation}
          setValidation={setValidation}
          problem={problem}
          windows={windows}
          setWindows={setWindows}
        />
        <fieldset>
          <legend>Metrics</legend>
          {catalog?.metrics
            .filter((m) => m.problem === problem)
            .map((m) => (
              <label key={m.name}>
                <input
                  type="checkbox"
                  checked={metrics.includes(m.name)}
                  onChange={(e) =>
                    setMetrics(
                      e.target.checked
                        ? [...metrics, m.name]
                        : metrics.filter((v) => v !== m.name),
                    )
                  }
                />
                {m.name}
              </label>
            ))}
        </fieldset>
        <ComparisonFields />
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button disabled={busy || !metrics.length}>
          {busy ? 'Working…' : 'Create laboratory'}
        </button>
      </form>
    </div>
  );
}

function optionalProtocolFields(data: FormData) {
  return {
    groupColumn: data.get('group') || null,
    dateColumn: data.get('date') || null,
    repetitions: Number(data.get('repetitions') || 2),
  };
}
function appendSeparator(form: FormData, separator: string) {
  if (separator) form.append('separator', separator);
}

function DatasetPreview({ dataset }: { dataset: Dataset | undefined }) {
  if (!dataset) return null;
  return (
    <details>
      <summary>Schema and first 20 rows</summary>
      <pre>
        {JSON.stringify(
          { columns: dataset.columns, rows: dataset.preview },
          null,
          2,
        )}
      </pre>
    </details>
  );
}

function mergeDatasets(loaded: Dataset[], current: Dataset[]) {
  return [
    ...new Map(
      [...loaded, ...current].map((dataset) => [dataset.id, dataset]),
    ).values(),
  ];
}

async function uploadSelectedFile(
  files: FileList | null,
  upload: (file: File) => Promise<void>,
) {
  const file = files?.[0];
  if (file) await upload(file);
}
