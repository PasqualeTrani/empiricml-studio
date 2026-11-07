import { navigateStudio } from '../knowledge/navigation';
import { Filters } from './Filters';
import { catalog, type Dashboard } from './types';
import {
  duplicateDashboard,
  type DashboardState,
  type Exploration,
  type PageEditing,
} from './useWorkspace';

const statuses = {
  saved: 'Bozza salvata',
  dirty: 'Modifiche da salvare',
  saving: 'Salvataggio…',
  error: 'Salvataggio non riuscito',
  conflict:
    'Conflitto: duplica la dashboard per conservare le modifiche locali',
};
export function WorkspaceToolbar({
  state,
  exploration,
  onClose,
  onOpen,
}: {
  state: DashboardState;
  exploration: Exploration;
  onClose: () => void;
  onOpen: (value: Dashboard) => void;
}) {
  async function toggle() {
    if (state.editing && !(await state.store.flush())) return;
    state.setEditing(!state.editing);
    exploration.reset();
  }
  return (
    <header className="dashboard-toolbar">
      <button
        onClick={() => void navigateStudio(onClose)}
        disabled={state.locked}
      >
        ← Data
      </button>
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
      <span role="status">
        {state.editing ? statuses[state.status] : 'Pubblicata · consultazione'}
      </span>
      <button
        disabled={state.locked || (state.editing && !state.value.published)}
        onClick={() => void toggle()}
      >
        {state.editing ? 'Apri pubblicazione' : 'Modifica bozza'}
      </button>
      {state.editing && (
        <button
          className="btn-primary"
          disabled={state.busy || !state.value.title.trim()}
          onClick={() => void state.publish()}
        >
          Pubblica
        </button>
      )}
      <button
        disabled={state.locked}
        onClick={() => void duplicateDashboard(state, onOpen)}
      >
        Duplica dashboard
      </button>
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
  state,
  exploration,
  loading,
}: {
  state: DashboardState;
  exploration: Exploration;
  loading: boolean;
}) {
  const { filters, setFilters, selections, setSelections } = exploration;
  return (
    <div className="dashboard-filterbar">
      <Filters
        value={filters}
        sources={state.sources.filter((s) =>
          state.definition.datasetIds.includes(s.id),
        )}
        formulas={state.definition.formulas}
        onChange={setFilters}
        label="Filtri comuni"
      />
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
      <button onClick={exploration.reset}>Azzera esplorazione</button>
      {loading && <span role="status">Aggiornamento dati…</span>}
    </div>
  );
}
export function CatalogBar({
  state,
  exploration,
  actions,
}: {
  state: DashboardState;
  exploration: Exploration;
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
        <button key={kind} onClick={() => actions.add(kind)}>
          {label}
        </button>
      ))}
      <button onClick={() => state.undo()}>Annulla</button>
      <button onClick={() => state.undo(true)}>Ripristina</button>
      <button disabled={!exploration.selected} onClick={actions.duplicateItem}>
        Duplica elemento
      </button>
      <button disabled={!exploration.selected} onClick={actions.remove}>
        Elimina elemento
      </button>
      <button onClick={() => exploration.select('')}>Pagina e dati</button>
    </div>
  );
}
