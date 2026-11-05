import { navigateStudio } from './navigation';
import { ProjectEnvironment, environmentStatus } from './ProjectEnvironment';
import type { PythonNotebook } from './types';
import { usePythonNotebook } from './usePythonNotebook';

export default function PythonNotebookPage({
  initial,
  onClose,
}: {
  initial: PythonNotebook;
  onClose: () => void;
}) {
  const {
    resource,
    frame,
    launch,
    environment,
    showEnvironment,
    setShowEnvironment,
    error,
    ready,
    retry,
  } = usePythonNotebook(initial);
  return (
    <section className="knowledge-page" aria-label="Editor Notebook Python">
      <header className="knowledge-page-header">
        <button
          className="btn-secondary"
          onClick={() => void navigateStudio(onClose)}
        >
          ← Torna alla raccolta
        </button>
        <span>{resource.title}</span>
        <a
          className="btn-secondary"
          href={`/api/v1/python-notebooks/${resource.id}/export`}
          download
          onClick={(event) => {
            event.preventDefault();
            void navigateStudio(() => {
              const link = document.createElement('a');
              link.href = `/api/v1/python-notebooks/${resource.id}/export`;
              link.download = `${resource.title}.ipynb`;
              link.click();
            });
          }}
        >
          Download .ipynb
        </a>
        {!ready && (
          <button
            className="btn-secondary ml-auto"
            onClick={() => setShowEnvironment(true)}
          >
            Python · Ambiente del progetto
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {!ready && launch && (
        <div className="flex gap-3 items-center p-3" role="status">
          {launch.origin.endsWith('.app.github.dev') && (
            <>
              <span>
                Al primo accesso, conferma l'autorizzazione di GitHub nella
                nuova scheda, poi riprova.
              </span>
              <a
                className="btn-secondary"
                href={`${launch.origin}/access`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Autorizza Notebook
              </a>
            </>
          )}
          <button className="btn-secondary" onClick={retry}>
            Riprova apertura
          </button>
        </div>
      )}
      {launch ? (
        <iframe
          ref={frame}
          src={launch.url}
          title="Jupyter Notebook"
          className="studio-jupyter-frame"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-modals"
        />
      ) : (
        <p role="status">{environmentStatus(environment?.operation.status)}</p>
      )}
      {showEnvironment && (
        <ProjectEnvironment
          projectId={initial.projectId}
          onClose={() => setShowEnvironment(false)}
        />
      )}
    </section>
  );
}
