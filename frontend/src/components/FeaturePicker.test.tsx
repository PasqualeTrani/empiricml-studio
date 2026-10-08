import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { FeaturePicker } from './FeaturePicker';

function Picker() {
  const [values, setValues] = useState<string[]>([]);
  return (
    <FeaturePicker
      label="Features"
      values={values}
      available={[' original ', 'generated one', 'generated two']}
      generated={['generated one', 'generated two']}
      onChange={setValues}
    />
  );
}

it('searches and selects exact names in order, keeps the panel open and limits bulk actions to matches', () => {
  render(<Picker />);
  fireEvent.click(screen.getByRole('button', { name: /Seleziona feature/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'original' }));
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'generated' },
  });
  fireEvent.click(screen.getByText('Seleziona risultati'));
  expect(screen.getByRole('button', { name: /3 selezionate/ })).toBeTruthy();
  expect(
    screen
      .getByRole('button', { name: 'Rimuovi original' })
      .getAttribute('aria-label'),
  ).toBe('Rimuovi  original ');
  fireEvent.click(screen.getByText('Seleziona risultati'));
  expect(screen.getByRole('button', { name: /3 selezionate/ })).toBeTruthy();
  fireEvent.click(screen.getByText('Deseleziona risultati'));
  expect(screen.getByRole('button', { name: /1 selezionate/ })).toBeTruthy();
});

it('closes on Escape before the editor and restores keyboard focus', () => {
  const close = vi.fn();
  render(
    <div onKeyDown={close}>
      <Picker />
    </div>,
  );
  const trigger = screen.getByRole('button', { name: /Seleziona feature/ });
  fireEvent.click(trigger);
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(trigger);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('limits ordered tuple selection to two distinct columns and keeps invalid selections removable', () => {
  const change = vi.fn();
  render(
    <FeaturePicker
      label="Tuple"
      values={['missing', ' original ']}
      available={[' original ', 'third']}
      limit={2}
      onChange={change}
    />,
  );
  expect(screen.getByText('Non disponibile')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Seleziona feature/ }));
  expect(
    (screen.getByRole('checkbox', { name: 'third' }) as HTMLInputElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Rimuovi missing' }));
  expect(change).toHaveBeenCalledWith([' original ']);
});
