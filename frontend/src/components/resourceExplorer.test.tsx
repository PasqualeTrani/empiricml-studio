import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useState } from 'react';
import { ResourceTable } from './ResourceTable';
import { ResourceWindow } from './ResourceWindow';
import { ProjectSidebar, projectSections } from './ProjectSidebar';
import { DatasetTree } from '../etl/DatasetTree';
import type { NavigationDetail } from '../knowledge/navigation';
import { useExperimentShortcuts } from '../hooks/useExperimentSelection';

it('restores the supplied creation trigger after its pending state released focus', async () => {
  const trigger = document.createElement('button');
  document.body.appendChild(trigger);
  try {
    trigger.focus();
    trigger.blur();
    const view = render(
      <ResourceWindow title="Resource" onClose={vi.fn()} returnFocus={trigger}>
        <input aria-label="Resource title" />
      </ResourceWindow>,
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Chiudi finestra' }),
      ),
    );
    view.unmount();
    expect(document.activeElement).toBe(trigger);
  } finally {
    trigger.remove();
  }
});

it('does not steal focus already placed inside a newly opened window', () => {
  vi.useFakeTimers();
  try {
    render(
      <ResourceWindow title="Resource" onClose={vi.fn()}>
        <button>Editor control</button>
      </ResourceWindow>,
    );
    const control = screen.getByRole('button', { name: 'Editor control' });
    control.focus();
    act(() => vi.advanceTimersByTime(50));
    expect(document.activeElement).toBe(control);
  } finally {
    vi.useRealTimers();
  }
});

it('keeps experiment canvas shortcuts active inside the resource window', () => {
  const remove = vi.fn();
  function Canvas() {
    useExperimentShortcuts({
      blocked: false,
      cancel: vi.fn(),
      remove,
      escapeActive: false,
    });
    return <button>Canvas</button>;
  }
  render(
    <ResourceWindow title="Experiment" onClose={vi.fn()}>
      <Canvas />
    </ResourceWindow>,
  );
  fireEvent.keyDown(screen.getByRole('button', { name: 'Canvas' }), {
    key: 'Delete',
  });
  expect(remove).toHaveBeenCalledOnce();
});

it('offers exactly nine sections in order with accessible active state', () => {
  const select = vi.fn();
  render(
    <ProjectSidebar section="connections" onSelect={select} onBack={vi.fn()} />,
  );
  expect(
    screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label')),
  ).toEqual([
    'Tutti i progetti',
    ...projectSections.map((section) => section.label),
  ]);
  expect(
    screen
      .getByRole('button', { name: 'Connessioni' })
      .getAttribute('aria-current'),
  ).toBe('page');
  fireEvent.click(screen.getByRole('button', { name: 'Dataset' }));
  expect(select).toHaveBeenCalledWith('datasets');
});

it('sorts raw numbers, distinguishes zero from missing values and isolates keyboard menus', () => {
  const open = vi.fn(),
    remove = vi.fn(),
    disabled = vi.fn();
  render(
    <ResourceTable
      label="Resources"
      items={[
        { id: 'b', name: 'Beta', size: 10 },
        { id: 'a', name: 'Alpha', size: 0 },
        { id: 'c', name: 'Gamma', size: null },
      ]}
      columns={[
        { label: 'Name', value: (item) => item.name },
        { label: 'Size', value: (item) => item.size },
      ]}
      onOpen={open}
      actions={() => [
        { label: 'Unavailable', disabled: true, run: disabled },
        { label: 'Delete', run: remove },
      ]}
    />,
  );
  expect(
    screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.getAttribute('aria-label')),
  ).toEqual(['Alpha', 'Beta', 'Gamma']);
  expect(screen.queryByRole('columnheader', { name: 'Azioni' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Azioni Alpha' })).toBeNull();
  expect(screen.getByRole('row', { name: 'Alpha' }).textContent).toContain('0');
  expect(screen.getByRole('row', { name: 'Gamma' }).textContent).toContain('—');
  fireEvent.click(screen.getByRole('button', { name: 'Size' }));
  const row = screen.getByRole('row', { name: 'Beta' });
  row.focus();
  fireEvent.keyDown(row, { key: 'F10', shiftKey: true });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Unavailable' }));
  expect(disabled).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Unavailable' }), {
    key: 'ArrowDown',
  });
  expect(document.activeElement).toBe(
    screen.getByRole('menuitem', { name: 'Delete' }),
  );
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  expect(remove).toHaveBeenCalledOnce();
  expect(open).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(row);
});

it('keeps tables mounted, waits for save guards and restores row focus after dismissal', async () => {
  let accept!: (saved: boolean) => void;
  const pending = () =>
    new Promise<boolean>((resolve) => {
      accept = resolve;
    });
  const guard = (event: Event) =>
    (event as CustomEvent<NavigationDetail>).detail.waitUntil(pending());
  window.addEventListener('studio-before-navigate', guard);
  function Probe() {
    const [opened, setOpened] = useState(false);
    return (
      <div className="studio-shell">
        <ResourceTable
          label="Items"
          items={[{ id: 'a', name: 'Alpha' }]}
          columns={[{ label: 'Name', value: (item) => item.name }]}
          actions={() => []}
          onOpen={() => setOpened(true)}
        />
        {opened && (
          <ResourceWindow title="Detail" onClose={() => setOpened(false)}>
            <input aria-label="Draft" />
          </ResourceWindow>
        )}
      </div>
    );
  }
  const view = render(<Probe />);
  try {
    const row = screen.getByRole('row', { name: 'Alpha' });
    row.focus();
    fireEvent.click(row);
    expect(view.container.querySelector('tr[aria-label=Alpha]')).toBe(row);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Chiudi finestra' }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi finestra' }));
    await act(async () => accept(false));
    expect(screen.getByRole('dialog', { name: 'Detail' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    await act(async () => accept(true));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(row);
  } finally {
    window.removeEventListener('studio-before-navigate', guard);
  }
});

it('navigates nested folders and previews the exact selected partition', () => {
  const preview = vi.fn();
  render(
    <DatasetTree
      files={['v10', 'v2'].map((version) => ({
        versionId: version,
        logicalPath: `${version}/data.parquet`,
        path: '',
        sizeBytes: 0,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      }))}
      onPreview={preview}
    />,
  );
  expect(
    screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.getAttribute('aria-label')),
  ).toEqual(['v2', 'v10']);
  fireEvent.click(screen.getByRole('row', { name: 'v10' }));
  fireEvent.contextMenu(screen.getByRole('row', { name: 'data.parquet' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Anteprima dati' }));
  expect(preview).toHaveBeenCalledWith('v10');
  fireEvent.click(screen.getByRole('button', { name: 'Livello superiore' }));
  expect(screen.getByRole('row', { name: 'v2' })).toBeTruthy();
});

it('shows only name and spinner while loading and disables opening and actions', () => {
  const open = vi.fn(),
    remove = vi.fn();
  render(
    <ResourceTable
      label="Pending"
      items={[{ id: 'p', name: 'Pending file', size: 100 }]}
      columns={[
        { label: 'Name', value: (item) => item.name },
        { label: 'Size', value: (item) => item.size },
      ]}
      presentation={() => ({ status: 'loading' })}
      onOpen={open}
      actions={() => [{ label: 'Delete', run: remove }]}
    />,
  );
  const row = screen.getByRole('row', { name: 'Pending file' });
  expect(row.querySelectorAll('td')).toHaveLength(2);
  expect(row.querySelectorAll('td')[1].textContent).toBe('');
  expect(screen.getByRole('status')).toBeTruthy();
  fireEvent.click(row);
  fireEvent.keyDown(row, { key: 'Enter' });
  expect(open).not.toHaveBeenCalled();
  fireEvent.keyDown(row, { key: 'ContextMenu' });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Delete' }), {
    key: 'Escape',
  });
  expect(document.activeElement).toBe(row);
});
