import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { StepFeatureGrid } from './StepFeatureGrid';

it('preserves exact names, selection order and tuple limits while filtering', () => {
  const onChange = vi.fn();
  const props = {
    label: 'Features',
    available: [' a ', 'a', 'generated'],
    generated: ['generated'],
    values: [' a '],
    limit: 2,
    onChange,
  };
  const view = render(<StepFeatureGrid {...props} />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'GENERATED' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'generated' }));
  expect(onChange).toHaveBeenLastCalledWith([' a ', 'generated']);
  view.rerender(<StepFeatureGrid {...props} values={[' a ', 'generated']} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  expect(
    screen.getByRole('button', {
      name: (_, element) => element.getAttribute('aria-label') === 'a',
    }),
  ).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByRole('button', { name: 'generated' }));
  expect(onChange).toHaveBeenLastCalledWith([' a ']);
});

it('keeps unavailable selections removable during loading and preview errors', () => {
  const onChange = vi.fn();
  const props = {
    label: 'Features',
    available: [],
    values: ['removed'],
    onChange,
  };
  const view = render(<StepFeatureGrid {...props} status="Loading preview" />);
  expect(screen.getByRole('status').textContent).toBe('Loading preview');
  fireEvent.click(screen.getByRole('button', { name: 'removed' }));
  expect(onChange).toHaveBeenLastCalledWith([]);
  view.rerender(<StepFeatureGrid {...props} status="Preview failed" />);
  expect(screen.getByRole('status').textContent).toBe('Preview failed');
  expect(screen.getAllByRole('button')).toHaveLength(1);
  view.rerender(<StepFeatureGrid {...props} />);
  expect(screen.getByText(/Non disponibile/)).toBeTruthy();
});
