import { ReadModeSelect } from '../etl/DatasetSettings';
import { FlaskConical } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '../api';
import { datasetChoices, datasetLabel } from '../etl/datasetChoices';
import { useModalFocus } from '../hooks/useModalFocus';
import { Catalog, Dataset, Laboratory } from '../types/empiric';
import { ComparisonFields, comparisonPayload } from './ComparisonFields';
import { DataPreviewTable } from './DataPreviewTable';
import { TestDatasetPicker } from './TestDatasetPicker';
import { emptyTimeWindow, windowPayload } from './TimeWindowsFields';
import { ValidationFields, protocolPayload } from './ValidationFields';
import { revealInvalidField } from './revealInvalidField';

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
  const [readMode, setReadMode] = useState<'latest' | 'all'>('latest');
  const [testReadMode, setTestReadMode] = useState<'latest' | 'all'>('latest');
  const [datasetId, setDatasetId] = useState('');
  const [testDatasetId, setTestDatasetId] = useState('');
  const [target, setTarget] = useState('');
  const [problem, setProblem] = useState('binary');
  const [validation, setValidation] = useState('StratifiedKFold');
  const [metrics, setMetrics] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [windows, setWindows] = useState(() => [emptyTimeWindow()]);
  const dataset = datasets.find((d) => d.id === datasetId);
  useEffect(() => {
    if (isOpen) {
      setWindows([emptyTimeWindow()]);
      Promise.all([api<Dataset[]>('/datasets'), api<Catalog>('/catalogs')])
        .then(([d, c]) => {
          setDatasets(datasetChoices(d, projectId));
          setCatalog(c);
        })
        .catch((e) => setError(String(e)));
    }
  }, [isOpen, projectId]);
  const pending = busy;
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
          if (busy) return;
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
                datasetSelection: selection(datasets, datasetId, readMode),
                testDatasetSelection: selection(
                  datasets,
                  testDatasetId,
                  testReadMode,
                ),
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
            <ReadModeSelect value={readMode} onChange={setReadMode} />
            <DatasetPreview dataset={dataset} />
            <details>
              <summary>
                Test set separato (opzionale)
                {testDatasetId ? ' · Test set selezionato' : ''}
              </summary>
              <TestDatasetPicker
                projectId={projectId}
                trainingId={datasetId}
                value={testDatasetId}
                onChange={setTestDatasetId}
                readMode={testReadMode}
                onReadMode={setTestReadMode}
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
            <LaboratoryMetrics
              catalog={catalog}
              problem={problem}
              metrics={metrics}
              setMetrics={setMetrics}
            />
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
      <summary>Anteprima (prime 5 righe)</summary>
      <div className="table-scroll">
        <DataPreviewTable
          columns={dataset.columns}
          rows={dataset.preview.slice(0, 5)}
          label="Anteprima dataset"
        />
      </div>
    </details>
  );
}

function LaboratoryMetrics({
  catalog,
  problem,
  metrics,
  setMetrics,
}: {
  catalog: Catalog | null;
  problem: string;
  metrics: string[];
  setMetrics: (metrics: string[]) => void;
}) {
  return (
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
  );
}

function selection(
  datasets: Dataset[],
  identifier: string,
  readMode: 'latest' | 'all',
) {
  const projectDatasetId = datasets.find(
    (d) => d.id === identifier,
  )?.projectDatasetId;
  return projectDatasetId ? { projectDatasetId, readMode } : undefined;
}
