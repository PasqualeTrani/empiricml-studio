import { useState } from 'react';
import { ContextMenu, type MenuPosition } from './ContextMenu';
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
  const [menu, setMenu] = useState<(MenuPosition & { page: Page }) | null>(
    null,
  );
  function append(next: Page) {
    change({ ...definition, pages: [...definition.pages, next] });
    switchPage(next.id);
  }
  function remove(id: string) {
    if (definition.pages.length === 1) return;
    const pages = definition.pages.filter((p) => p.id !== id);
    change({ ...definition, pages });
    if (page.id === id) switchPage(pages[0].id);
  }
  function move(id: string, direction: number) {
    const pages = [...definition.pages],
      index = pages.findIndex((p) => p.id === id);
    if (!pages[index + direction]) return;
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
        <PageTab
          key={p.id}
          p={p}
          active={page.id === p.id}
          editing={editing}
          switchPage={switchPage}
          setMenu={setMenu}
        />
      ))}
      {editing && (
        <button
          aria-label="Aggiungi pagina"
          title="Aggiungi pagina"
          onClick={() => append(newPage())}
        >
          +
        </button>
      )}
      {menu && (
        <ContextMenu
          position={menu}
          onClose={() => setMenu(null)}
          actions={[
            { label: 'Duplica pagina', run: () => append(copyPage(menu.page)) },
            {
              label: 'Elimina pagina',
              disabled: definition.pages.length === 1,
              run: () => remove(menu.page.id),
            },
            {
              label: 'Sposta pagina prima',
              disabled: definition.pages[0].id === menu.page.id,
              run: () => move(menu.page.id, -1),
            },
            {
              label: 'Sposta pagina dopo',
              disabled: definition.pages.at(-1)!.id === menu.page.id,
              run: () => move(menu.page.id, 1),
            },
          ]}
        />
      )}
    </nav>
  );
}

function PageTab({
  p,
  active,
  editing,
  switchPage,
  setMenu,
}: {
  p: Page;
  active: boolean;
  editing: boolean;
  switchPage: (id: string) => void;
  setMenu: (menu: MenuPosition & { page: Page }) => void;
}) {
  return (
    <button
      aria-current={active ? 'page' : undefined}
      onClick={() => switchPage(p.id)}
      onContextMenu={(event) => {
        if (!editing) return;
        event.preventDefault();
        setMenu({
          x: event.clientX,
          y: event.clientY,
          anchor: event.currentTarget,
          page: p,
        });
      }}
      onKeyDown={(event) => {
        if (
          editing &&
          (event.key === 'ContextMenu' ||
            (event.shiftKey && event.key === 'F10'))
        ) {
          event.preventDefault();
          const bounds = event.currentTarget.getBoundingClientRect();
          setMenu({
            x: bounds.left,
            y: bounds.bottom,
            anchor: event.currentTarget,
            page: p,
          });
        }
      }}
    >
      {p.title}
    </button>
  );
}
