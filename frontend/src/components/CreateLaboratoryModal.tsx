import { datasetChoices, datasetLabel } from '../etl/datasetChoices';
import { emptyTimeWindow, windowPayload } from './TimeWindowsFields';
import { TestDatasetPicker } from './TestDatasetPicker';
import { revealInvalidField } from './revealInvalidField';
import { useDatasetUpload } from '../hooks/useDatasetUpload';
import { FlaskConical, LoaderCircle } from 'lucide-react';
import { useModalFocus } from '../hooks/useModalFocus';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { Catalog, Dataset, Laboratory } from '../types/empiric';
import { ComparisonFields, comparisonPayload } from './ComparisonFields';
import { ValidationFields, protocolPayload } from './ValidationFields';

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
  const [testDatasetId, setTestDatasetId] = useState('');
  const [testUploading, setTestUploading] = useState(false);
  const [target, setTarget] = useState('');
  const [problem, setProblem] = useState('binary');
  const [validation, setValidation] = useState('StratifiedKFold');
  const [metrics, setMetrics] = useState<string[]>([]);
  const [separator, setSeparator] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [windows, setWindows] = useState(() => [emptyTimeWindow()]);
  const dataset = datasets.find((d) => d.id === datasetId);
  useEffect(() => {
    if (isOpen) {
      setWindows([emptyTimeWindow()]);
      Promise.all([api<Dataset[]>('/datasets'), api<Catalog>('/catalogs')])
        .then(([d, c]) => {
          setDatasets((current) =>
            mergeDatasets(datasetChoices(d, projectId), current),
          );
          setCatalog(c);
        })
        .catch((e) => setError(String(e)));
    }
  }, [isOpen, projectId]);
  const { uploading, upload, uploadLock } = useDatasetUpload(
    separator,
    (saved) => {
      setDatasets((current) => mergeDatasets(current, [saved]));
      setDatasetId(saved.id);
      setTarget('');
    },
    setError,
  );
  const pending = busy || uploading || testUploading;
  if (!isOpen) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Crea Laboratorio"
      className="editor-overlay"
    >
      <form
        className="editor-panel creation-panel"
        onInvalidCapture={revealInvalidField}
        onSubmit={async (e) => {
          e.preventDefault();
          if (uploadLock.current || busy || testUploading) return;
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
                testDatasetId: testDatasetId || null,
                targetVariable: target,
                problem,
                validationMethod: validation,
                ...protocolPayload(data),
                ...optionalProtocolFields(data),
                ...windowPayload(validation, windows),
                metrics,
                ...comparisonPayload(data),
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
        <header className="modal-heading">
          <span className="modal-icon">
            <FlaskConical aria-hidden="true" />
          </span>
          <h2>Crea Laboratorio</h2>
        </header>
        {error && <p role="alert">{error}</p>}
        <div className="creation-identity">
          <label>
            Nome laboratorio
            <input ref={inputRef} name="name" required minLength={3} />
          </label>
          <label>
            Descrizione
            <textarea name="description" rows={1} />
          </label>
        </div>
        <div className="creation-columns">
          <section
            className="creation-column"
            aria-labelledby="dataset-heading"
          >
            <h3 id="dataset-heading">Dataset e problema</h3>
            <label>
              Separatore CSV (vuoto: rilevamento automatico)
              <input
                maxLength={1}
                value={separator}
                onChange={(e) => setSeparator(e.target.value)}
              />
            </label>
            <label>
              Carica CSV o Parquet
              <input
                type="file"
                accept=".csv,.parquet"
                disabled={pending}
                onChange={(e) => {
                  void uploadSelectedFile(e.target.files, upload);
                  e.target.value = '';
                }}
              />
            </label>
            {uploading && (
              <p role="status" className="upload-status">
                <LoaderCircle className="spinner" aria-hidden="true" />
                Caricamento dataset…
              </p>
            )}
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
                <option value="">Scegli un dataset</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {datasetLabel(d)} ({d.rows} righe)
                  </option>
                ))}
              </select>
            </label>
            <DatasetPreview dataset={dataset} />
            <details>
              <summary>
                Test set separato (opzionale)
                {testDatasetStatus(testUploading, testDatasetId)}
              </summary>
              <TestDatasetPicker
                projectId={projectId}
                trainingId={datasetId}
                value={testDatasetId}
                onChange={setTestDatasetId}
                onUploading={setTestUploading}
              />
            </details>
            <label>
              Target
              <select
                aria-label="Target"
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Scegli target</option>
                {dataset?.columns.map((c) => (
                  <option key={c.name}>{c.name}</option>
                ))}
              </select>
            </label>
            <label>
              Problema
              <select
                aria-label="Problema"
                value={problem}
                onChange={(e) => {
                  setProblem(e.target.value);
                  setMetrics([]);
                  setValidation('KFold');
                }}
              >
                <option value="binary">Classificazione binaria</option>
                <option value="regression">Regressione</option>
              </select>
            </label>
          </section>
          <section
            className="creation-column"
            aria-labelledby="validation-heading"
          >
            <h3 id="validation-heading">Validazione e metriche</h3>
            <ValidationFields
              catalog={catalog}
              validation={validation}
              setValidation={setValidation}
              problem={problem}
              windows={windows}
              setWindows={setWindows}
            />
            <fieldset>
              <legend>Metriche · {metrics.length} selezionate</legend>
              <div className="metric-options">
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
              </div>
            </fieldset>
          </section>
          <section
            className="creation-column"
            aria-label="Protocollo di confronto"
          >
            <ComparisonFields />
          </section>
        </div>
        <footer className="modal-actions">
          <span className="creation-selection">
            {metrics.length} metriche selezionate
          </span>
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button
            className="primary-action"
            disabled={pending || !metrics.length}
          >
            {busy ? 'Elaborazione…' : 'Crea Laboratorio'}
          </button>
        </footer>
      </form>
    </div>
  );
}

function optionalProtocolFields(data: FormData) {
  return {
    groupColumn: data.get('group') || null,
    dateColumn: data.get('date') || null,
  };
}

function DatasetPreview({ dataset }: { dataset: Dataset | undefined }) {
  if (!dataset) return null;
  return (
    <details>
      <summary>Schema e prime 20 righe</summary>
      <div className="table-scroll">
        <table className="native-table" aria-label="Anteprima dataset">
          <thead>
            <tr>
              {dataset.columns.map((c) => (
                <th key={c.name}>
                  {c.name}
                  <small>{c.type}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dataset.preview.map((row, index) => (
              <tr key={index}>
                {dataset.columns.map((c) => (
                  <td key={c.name}>{String(row[c.name] ?? '—')}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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

function testDatasetStatus(uploading: boolean, datasetId: string) {
  if (uploading) return ' · Caricamento test set…';
  return datasetId ? ' · Test set selezionato' : '';
}
