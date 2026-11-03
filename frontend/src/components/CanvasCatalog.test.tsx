import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasCatalog, EXPERIMENT_DRAG_MIME } from './CanvasCatalog';

it('shows every component without search or scrolling controls and uses native drag payloads', () => {
  const onAdd = vi.fn();
  render(
    <CanvasCatalog
      kind="transformer"
      items={['StandardScaler', 'Log1pFeatures', 'PCATransformer'].map(
        (name) => ({ name }),
      )}
      onAdd={onAdd}
      onCategory={vi.fn()}
    />,
  );
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Elementi successivi' }),
  ).toBeNull();
  const scaler = screen.getByRole('button', { name: 'Standard Scaler' });
  screen.getByRole('button', { name: 'PCA Transformer' });
  screen.getByRole('button', { name: 'Log1p Features' });
  const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
  fireEvent.dragStart(scaler, { dataTransfer });
  expect(dataTransfer.setData).toHaveBeenCalledWith(
    EXPERIMENT_DRAG_MIME,
    JSON.stringify({ kind: 'transformer', name: 'StandardScaler' }),
  );
  expect(onAdd).not.toHaveBeenCalled();
  fireEvent.click(scaler);
  expect(onAdd).toHaveBeenCalledWith('StandardScaler');
});
