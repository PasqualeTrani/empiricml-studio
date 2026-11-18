import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { WorkspaceToolbar } from './WorkspaceToolbar';
import type { DashboardState } from './useWorkspace';

it('uses action icons and leaves navigation to the resource window', () => {
  const state = {
    editing: true,
    locked: false,
    status: 'saved',
    value: { title: 'Metrics' },
    toggleEditing: vi.fn(),
  } as unknown as DashboardState;
  const props = { state, onOpen: vi.fn() };
  const { rerender } = render(<WorkspaceToolbar {...props} />);
  expect(
    screen.queryByRole('button', { name: 'Torna alle dashboard' }),
  ).toBeNull();
  const lock = screen.getByRole('button', { name: 'Blocca modifiche' });
  expect(lock.querySelector('.lucide-lock-keyhole')).toBeTruthy();
  fireEvent.click(lock);
  expect(state.toggleEditing).toHaveBeenCalledOnce();
  rerender(
    <WorkspaceToolbar {...props} state={{ ...state, editing: false }} />,
  );
  expect(
    screen
      .getByRole('button', { name: 'Modifica dashboard' })
      .querySelector('.lucide-pencil'),
  ).toBeTruthy();
});
