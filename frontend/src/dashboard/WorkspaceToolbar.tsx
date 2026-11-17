import { navigateStudio } from '../knowledge/navigation';
import { Copy, LockKeyhole, Pencil, Undo2 } from 'lucide-react';
import { catalog, type Dashboard } from './types';
import {
  duplicateDashboard,
  type DashboardState,
  type Exploration,
  type PageEditing,
} from './useWorkspace';

const statuses = {
  saved: 'Salvata',
  dirty: 'Modifiche da salvare',
  saving: 'Salvataggio…',
  error: 'Salvataggio non riuscito',
  conflict:
    'Conflitto: duplica la dashboard per conservare le modifiche locali',
};
export function WorkspaceToolbar({
  state,
  onClose,
  onOpen,
}: {
  state: DashboardState;
  onClose: () => void;
  onOpen: (value: Dashboard) => void;
}) {
  return (
    <header className="dashboard-header">
      <button
        aria-label="Torna alle dashboard"
        title="Torna alle dashboard"
        onClick={() => void navigateStudio(onClose)}
        disabled={state.locked}
      >
        <Undo2 size={22} />
      </button>
      <div className="dashboard-toolbar">
        {state.editing ? (
          <input
            disabled={state.locked}
            aria-label="Titolo dashboard"
            value={state.value.title}
            maxLength={200}
            onChange={(e) =>
              state.store.edit({ ...state.value, title: e.target.value })
            }
          />
        ) : (
          <h1>{state.value.title}</h1>
        )}
        <button
          disabled={state.locked}
          aria-label={state.editing ? 'Blocca modifiche' : 'Modifica dashboard'}
          title={state.editing ? 'Blocca modifiche' : 'Modifica dashboard'}
          onClick={() => void state.toggleEditing()}
        >
          {state.editing ? <Pencil size={20} /> : <LockKeyhole size={20} />}
        </button>
        <button
          disabled={state.locked}
          aria-label="Duplica dashboard"
          title="Duplica dashboard"
          onClick={() => void duplicateDashboard(state, onOpen)}
        >
          <Copy size={20} />
        </button>
        <label>
          Descrizione (opzionale)
          <input
            aria-label="Descrizione dashboard"
            value={state.value.description || ''}
            disabled={!state.editing || state.locked}
            maxLength={2000}
            onChange={(event) =>
              state.store.edit({
                ...state.value,
                description: event.target.value,
              })
            }
          />
        </label>
        <span role="status">{statuses[state.status]}</span>
      </div>
    </header>
  );
}

export function WorkspaceStatus({
  state,
  queryError,
}: {
  state: DashboardState;
  queryError: string;
}) {
  const error =
    state.error || state.store.state.error || state.sourceError || queryError;
  return (
    <>
      {error && (
        <p role="alert" className="dashboard-alert">
          {error}
        </p>
      )}
      {state.status === 'error' && (
        <button onClick={() => void state.store.flush()}>
          Riprova salvataggio
        </button>
      )}
      {state.stale && (
        <p className="dashboard-alert">
          Sono disponibili nuove versioni dei dataset.{' '}
          <button onClick={state.refresh}>Aggiorna dati</button>
        </p>
      )}
    </>
  );
}
export function FilterBar({
  exploration,
  loading,
}: {
  exploration: Exploration;
  loading: boolean;
}) {
  const { selections, setSelections } = exploration;
  return (
    <div className="dashboard-filterbar">
      {selections.map((s, i) => (
        <button
          key={i}
          onClick={() =>
            setSelections((current) => current.filter((_, n) => n !== i))
          }
        >
          {s.filter.column}: {s.filter.values.join(' / ')} ×
        </button>
      ))}
      {loading && <span role="status">Aggiornamento dati…</span>}
    </div>
  );
}
export function CatalogBar({
  state,
  actions,
}: {
  state: DashboardState;
  actions: PageEditing;
}) {
  if (!state.editing) return null;
  return (
    <div
      className="dashboard-catalog"
      aria-label="Catalogo elementi"
      inert={state.locked}
    >
      {catalog.map(([kind, label]) => (
        <button
          key={kind}
          aria-label={label}
          className="dashboard-catalog-button"
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData('application/x-dashboard-kind', kind);
            event.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => actions.add(kind)}
        >
          <img
            src={new URL(`./icons/${kind}.svg`, import.meta.url).href}
            width={32}
            height={32}
            alt=""
            draggable={false}
          />
          <span className="dashboard-catalog-tooltip" role="tooltip">
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}
