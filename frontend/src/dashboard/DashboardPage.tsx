import { Canvas } from './Canvas';
import { Detail } from './Detail';
import { Inspector } from './Inspector';
import { PageSettings } from './PageSettings';
import { PageNavigation } from './PageNavigation';
import {
  CatalogBar,
  FilterBar,
  WorkspaceStatus,
  WorkspaceToolbar,
} from './WorkspaceToolbar';
import { useDashboard } from './useDashboard';
import { useQueries } from './useQueries';
import {
  displayedDefinition,
  handleWorkspaceKey,
  useExploration,
  usePageEditing,
  type DashboardState,
  type Exploration,
  type PageEditing,
} from './useWorkspace';
import type { Dashboard } from './types';
import './dashboard.css';
import '../knowledge/knowledge.css';

export function DashboardPage({
  initial,
  onClose,
  onOpen,
}: {
  initial: Dashboard;
  onClose: () => void;
  onOpen: (value: Dashboard) => void;
}) {
  const state = useDashboard(initial);
  const exploration = useExploration(state.definition);
  const actions = usePageEditing(state, exploration);
  const view = displayedDefinition(state, exploration);
  const pageId = exploration.page.id;
  const currentPage = view.pages.find((page) => page.id === pageId)!;
  const request = {
    id: initial.id,
    definition: view,
    pageId,
    versions: state.versions,
    selections: exploration.selections,
    filters: exploration.filters,
  };
  const query = useQueries(request);
  return (
    <section
      className="dashboard-workspace"
      onKeyDown={(event) => handleWorkspaceKey(event, state, actions)}
      aria-label="Dashboard"
    >
      <WorkspaceToolbar
        state={state}
        exploration={exploration}
        onClose={onClose}
        onOpen={onOpen}
      />
      <WorkspaceStatus state={state} queryError={query.error} />
      <FilterBar
        state={state}
        exploration={exploration}
        loading={query.loading}
      />
      <PageNavigation state={state} exploration={exploration} />
      <CatalogBar state={state} exploration={exploration} actions={actions} />
      <div className="dashboard-body" inert={state.locked}>
        <Canvas
          page={currentPage}
          dashboardId={initial.id}
          editing={state.editing}
          selectedId={exploration.selectedId}
          results={query.results}
          onSelect={exploration.select}
          onChange={actions.changePage}
          onItemChange={actions.itemChange}
          onSelection={exploration.selection}
          onDetail={exploration.setDetail}
        />
        <WorkspaceInspector
          state={state}
          exploration={exploration}
          actions={actions}
        />
      </div>
      {exploration.detailId && (
        <Detail
          key={exploration.detailId}
          {...request}
          detailId={exploration.detailId}
          onClose={() => exploration.setDetail('')}
        />
      )}
    </section>
  );
}
function WorkspaceInspector({
  state,
  exploration,
  actions,
}: {
  state: DashboardState;
  exploration: Exploration;
  actions: PageEditing;
}) {
  if (!state.editing) return null;
  if (exploration.selected)
    return (
      <Inspector
        item={exploration.selected}
        definition={state.definition}
        sources={state.sources}
        dashboardId={state.value.id}
        onChange={actions.itemChange}
        onError={state.setError}
      />
    );
  return (
    <PageSettings
      definition={state.definition}
      page={exploration.page}
      sources={state.sources}
      onChange={state.change}
      onError={state.setError}
    />
  );
}
