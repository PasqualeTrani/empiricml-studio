import { useState } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

function Fixture({ remove }: { remove: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Elimina progetto</button>
      <ConfirmDeleteModal
        isOpen={open}
        title="Elimina progetto"
        itemName="Research"
        itemType="progetto"
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          await remove();
          setOpen(false);
        }}
      />
    </>
  );
}

it('requires exact lowercase confirmation for projects, traps focus and resets after cancellation', async () => {
  const remove = vi.fn(async () => {});
  render(<Fixture remove={remove} />);
  const origin = screen.getByRole('button', { name: 'Elimina progetto' });
  origin.focus();
  fireEvent.click(origin);
  const cancel = screen.getByRole('button', { name: 'Annulla' });
  await waitFor(() => expect(document.activeElement).toBe(cancel));
  const input = screen.getByLabelText('Digita delete per confermare');
  const confirm = screen.getByRole('button', {
    name: 'Elimina definitivamente',
  });
  for (const value of ['', 'DELETE', 'Delete', ' delete', 'delete ', 'wrong']) {
    fireEvent.change(input, { target: { value } });
    expect(confirm).toHaveProperty('disabled', true);
    fireEvent.click(confirm);
  }
  fireEvent.change(input, { target: { value: 'delete' } });
  expect(confirm).toHaveProperty('disabled', false);
  expect(remove).not.toHaveBeenCalled();
  confirm.focus();
  fireEvent.keyDown(confirm, { key: 'Tab' });
  expect(document.activeElement).toBe(input);
  fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(confirm);
  fireEvent.keyDown(confirm, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(origin);
  fireEvent.click(origin);
  expect(screen.getByLabelText('Digita delete per confermare')).toHaveProperty(
    'value',
    '',
  );
});

it('blocks repeated requests and dismissal while pending, then supports retry after failure', async () => {
  let fail!: (error: Error) => void;
  const remove = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    )
    .mockResolvedValue(undefined);
  render(<Fixture remove={remove} />);
  fireEvent.click(screen.getByRole('button', { name: 'Elimina progetto' }));
  fireEvent.change(screen.getByLabelText('Digita delete per confermare'), {
    target: { value: 'delete' },
  });
  const confirm = screen.getByRole('button', {
    name: 'Elimina definitivamente',
  });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(remove).toHaveBeenCalledOnce();
  await act(async () => fail(new Error('Active jobs prevent deletion')));
  expect(screen.getByRole('alert').textContent).toContain('Active jobs');
  fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(remove).toHaveBeenCalledTimes(2);
});

it('confirms non-project items without requiring typing delete and resets when project item changes', () => {
  const onConfirm = vi.fn();
  const view = render(
    <ConfirmDeleteModal
      isOpen={true}
      title="Elimina laboratorio"
      itemType="laboratorio"
      itemName="First"
      onCancel={vi.fn()}
      onConfirm={onConfirm}
    />,
  );
  expect(screen.queryByLabelText('Digita delete per confermare')).toBeNull();
  const confirm = screen.getByRole('button', {
    name: 'Elimina definitivamente',
  });
  expect(confirm).toHaveProperty('disabled', false);
  fireEvent.click(confirm);
  expect(onConfirm).toHaveBeenCalledOnce();

  view.rerender(
    <ConfirmDeleteModal
      isOpen={true}
      title="Elimina progetto"
      itemType="progetto"
      itemName="First"
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText('Digita delete per confermare'), {
    target: { value: 'delete' },
  });
  view.rerender(
    <ConfirmDeleteModal
      isOpen={true}
      title="Elimina progetto"
      itemType="progetto"
      itemName="Second"
      onCancel={vi.fn()}
      onConfirm={vi.fn()}
    />,
  );
  expect(screen.getByLabelText('Digita delete per confermare')).toHaveProperty(
    'value',
    '',
  );
});
