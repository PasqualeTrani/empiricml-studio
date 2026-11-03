import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CanvasCatalog } from '../components/CanvasCatalog';

afterEach(() => vi.useRealTimers());
it('advances one item per tick, stops at both ends and pauses for dialogs, category changes and leave', () => {
  vi.useFakeTimers();
  const props = {
    kind: 'model' as const,
    items: ['a', 'b', 'c', 'd'].map((name) => ({ name })),
    onAdd: vi.fn(),
    query: '',
    onQueryChange: vi.fn(),
    onCategory: vi.fn(),
  };
  const view = render(<CanvasCatalog {...props} />);
  const row = view.container.querySelector('.catalog-items')!;
  Object.defineProperties(row, {
    clientWidth: { value: 200 },
    scrollWidth: { value: 400 },
  });
  Array.from(row.children).forEach((child, index) =>
    Object.defineProperty(child, 'offsetLeft', { value: index * 100 }),
  );
  fireEvent.scroll(row);
  const next = screen.getByRole('button', { name: 'Elementi successivi' });
  const previous = screen.getByRole('button', { name: 'Elementi precedenti' });
  expect(previous).toHaveProperty('disabled', true);
  fireEvent.pointerEnter(next);
  act(() => vi.advanceTimersByTime(350));
  expect(row.scrollLeft).toBe(100);
  act(() => vi.advanceTimersByTime(700));
  expect(row.scrollLeft).toBe(200);
  expect(next).toHaveProperty('disabled', true);
  fireEvent.click(previous);
  expect(row.scrollLeft).toBe(100);
  fireEvent.pointerEnter(previous);
  fireEvent.pointerLeave(previous);
  act(() => vi.advanceTimersByTime(700));
  expect(row.scrollLeft).toBe(100);
  fireEvent.pointerEnter(previous);
  view.rerender(<CanvasCatalog {...props} dialogOpen />);
  act(() => vi.advanceTimersByTime(700));
  expect(row.scrollLeft).toBe(100);
  view.rerender(<CanvasCatalog {...props} />);
  fireEvent.pointerEnter(previous);
  act(() => vi.advanceTimersByTime(1050));
  expect(row.scrollLeft).toBe(0);
  expect(previous).toHaveProperty('disabled', true);
  fireEvent.pointerEnter(next);
  view.rerender(<CanvasCatalog {...props} kind={null} />);
  act(() => vi.advanceTimersByTime(700));
  expect(vi.getTimerCount()).toBe(0);
});
