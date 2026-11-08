import { Download, Lock, Pencil, Undo2 } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { api, post } from '../api';
import { formatTimestamp } from '../components/formatTimestamp';
import './knowledge.css';
import { exportMarkdown } from './markdownFiles';
import { navigateStudio } from './navigation';
import {
  collectionOf,
  payload,
  type Resource,
  type KnowledgeResource,
} from './types';
import { useAutosave } from './useAutosave';

const DocumentEditor = lazy(() => import('./DocumentEditor'));
const PythonNotebookPage = lazy(() => import('./PythonNotebookPage'));
const DiagramEditor = lazy(() => import('./DiagramEditor'));
const labels = {
  saved: 'Salvato',
  dirty: 'Modifiche da salvare',
  saving: 'Salvataggio…',
  error: 'Errore di salvataggio',
  conflict: 'Conflitto: modificato in un’altra scheda',
};

export function KnowledgePage({
  initial,
  onClose,
}: {
  initial: KnowledgeResource;
  onClose: () => void;
}) {
  if ('resourceType' in initial)
    return (
      <Suspense fallback={<p role="status">Caricamento Notebook…</p>}>
        <PythonNotebookPage initial={initial} onClose={onClose} />
      </Suspense>
    );
  return <LegacyKnowledgePage initial={initial} onClose={onClose} />;
}

function LegacyKnowledgePage({
  initial,
  onClose,
}: {
  initial: Resource;
  onClose: () => void;
}) {
  const [resource, setResource] = useState(initial);
  const [generation, setGeneration] = useState(0);
  return (
    <ResourcePage
      key={`${resource.id}-${generation}`}
      initial={resource}
      onClose={onClose}
      onReplace={(next) => {
        setResource(next);
        setGeneration((value) => value + 1);
      }}
    />
  );
}
function ResourcePage({
  initial,
  onClose,
  onReplace,
}: {
  initial: Resource;
  onClose: () => void;
  onReplace: (next: Resource) => void;
}) {
  const save = useAutosave(initial);
  const [readOnly, setReadOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const value = save.value;
  async function resolve(copy: boolean) {
    setBusy(true);
    setError('');
    try {
      const next = await resolveResource(value, copy);
      onReplace(next);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="knowledge-page"
      aria-label={'markdown' in value ? 'Editor documento' : 'Editor Schema'}
    >
      <header className="knowledge-page-header">
        <button
          className="btn-secondary editor-back"
          aria-label="Torna alla raccolta"
          title="Torna alla raccolta"
          onClick={() => void navigateStudio(onClose)}
        >
          <Undo2 size={22} aria-hidden="true" />
        </button>
        <span role="status" aria-live="polite">
          {save.status === 'saved' ? '' : labels[save.status]}
        </span>
        {save.status === 'error' && (
          <button className="btn-secondary" onClick={() => void save.flush()}>
            Riprova
          </button>
        )}
        {'markdown' in value && (
          <DocumentActions
            readOnly={readOnly}
            setReadOnly={setReadOnly}
            title={value.title}
            markdown={value.markdown}
          />
        )}
      </header>
      {(save.error || error) && (
        <p role="alert" className="px-5">
          {error || save.error}
        </p>
      )}
      {save.status === 'conflict' && (
        <div className="knowledge-conflict">
          <p>
            Le modifiche locali sono conservate. Salva una copia oppure
            sostituiscile con la versione server.
          </p>
          <button
            className="btn-primary"
            disabled={busy}
            onClick={() => void resolve(true)}
          >
            Salva una copia
          </button>
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  'Scartare le modifiche locali e ricaricare la versione server?',
                )
              )
                void resolve(false);
            }}
          >
            Ricarica versione server
          </button>
        </div>
      )}
      <div className="knowledge-content" inert={busy}>
        <Suspense fallback={<p role="status">Caricamento editor…</p>}>
          {'markdown' in value ? (
            <div className="document-sheet">
              <input
                autoFocus
                aria-label="Titolo documento"
                maxLength={240}
                value={value.title}
                readOnly={readOnly}
                onChange={(event) =>
                  save.edit({ ...value, title: event.target.value })
                }
                className="knowledge-title"
              />
              <p className="document-meta">
                Aggiornato al {formatTimestamp(value.updatedAt)}
              </p>
              <DocumentEditor
                initial={'markdown' in initial ? initial.markdown : ''}
                readOnly={readOnly}
                onChange={(markdown) => save.edit({ ...value, markdown })}
              />
            </div>
          ) : (
            <>
              <input
                autoFocus
                aria-label="Titolo Schema"
                maxLength={240}
                value={value.title}
                onChange={(event) =>
                  save.edit({ ...value, title: event.target.value })
                }
                className="knowledge-title diagram-title"
              />
              <DiagramEditor
                notebookId={value.id}
                projectId={value.projectId}
                initial={value.definition}
                onChange={(definition) => save.edit({ ...value, definition })}
              />
            </>
          )}
        </Suspense>
      </div>
    </section>
  );
}

async function resolveResource(value: Resource, copy: boolean) {
  const collection = collectionOf(value);
  const next = copy
    ? await post<Resource>(
        collection === 'diagrams'
          ? `/diagrams/${value.id}/copies`
          : `/projects/${value.projectId}/${collection}`,
        {
          ...payload(value),
          title: `${value.title.slice(0, 230)} · Copia`,
        },
      )
    : await api<Resource>(`/${collection}/${value.id}`);
  return next;
}

function DocumentActions({
  readOnly,
  setReadOnly,
  title,
  markdown,
}: {
  readOnly: boolean;
  setReadOnly: (value: boolean) => void;
  title: string;
  markdown: string;
}) {
  const label = readOnly ? 'Passa alla modifica' : 'Passa alla lettura';
  return (
    <>
      <button
        className="btn-secondary"
        aria-pressed={readOnly}
        aria-label={label}
        title={label}
        onClick={() => setReadOnly(!readOnly)}
      >
        {readOnly ? <Lock size={18} /> : <Pencil size={18} />}
      </button>
      <button
        className="btn-secondary"
        onClick={() => exportMarkdown(title, markdown)}
      >
        <Download size={16} aria-hidden="true" /> Download
      </button>
    </>
  );
}
