import { copyPage } from './model';
import { newPage, type Page } from './types';
import type { DashboardState, Exploration } from './useWorkspace';
export function PageNavigation({
  state,
  exploration,
}: {
  state: DashboardState;
  exploration: Exploration;
}) {
  const { definition, editing, change } = state;
  const { page, switchPage } = exploration;
  function append(next: Page) {
    change({ ...definition, pages: [...definition.pages, next] });
    switchPage(next.id);
  }
  function remove() {
    const pages = definition.pages.filter((p) => p.id !== page.id);
    change({ ...definition, pages });
    switchPage(pages[0].id);
  }
  function move(direction: number) {
    const pages = [...definition.pages],
      index = pages.indexOf(page);
    [pages[index], pages[index + direction]] = [
      pages[index + direction],
      pages[index],
    ];
    change({ ...definition, pages });
  }
  return (
    <nav
      className="dashboard-pages"
      aria-label="Pagine dashboard"
      inert={state.locked}
    >
      {definition.pages.map((p) => (
        <button
          key={p.id}
          aria-current={page.id === p.id ? 'page' : undefined}
          onClick={() => switchPage(p.id)}
        >
          {p.title}
        </button>
      ))}
      {editing && (
        <>
          <button onClick={() => append(newPage())}>+ Pagina</button>
          <button onClick={() => append(copyPage(page))}>Duplica pagina</button>
          <button disabled={definition.pages.length === 1} onClick={remove}>
            Elimina pagina
          </button>
          <button
            aria-label="Sposta pagina prima"
            disabled={definition.pages.indexOf(page) === 0}
            onClick={() => move(-1)}
          >
            ←
          </button>
          <button
            aria-label="Sposta pagina dopo"
            disabled={
              definition.pages.indexOf(page) === definition.pages.length - 1
            }
            onClick={() => move(1)}
          >
            →
          </button>
        </>
      )}
    </nav>
  );
}
