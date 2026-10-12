import { ValidationFields } from './ValidationFields';
import { Catalog } from '../types/empiric';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ComparisonFields, comparisonPayload } from './ComparisonFields';
import { formatTimestamp } from './formatTimestamp';

it.each([
  ['2026-10-08T14:05:58Z', '2026-10-08 14:05 UTC'],
  ['2026-10-08T00:05:00+02:00', '2026-10-07 22:05 UTC'],
  ['2026-10-08T23:05:00-02:00', '2026-10-09 01:05 UTC'],
  ['2026-10-08T14:05:00', '2026-10-08 14:05 UTC'],
  [null, '—'],
  [undefined, '—'],
  ['', '—'],
  ['invalid', '—'],
])('formats %s in UTC', (value, expected) =>
  expect(formatTimestamp(value)).toBe(expected),
);

it('preserves comparison settings while submitting only the active mode', () => {
  const { container } = render(
    <form>
      <ComparisonFields />
    </form>,
  );
  const payload = () =>
    comparisonPayload(new FormData(container.querySelector('form')!));
  expect(payload()).toEqual({
    comparisonMode: 'threshold',
    thresholdPercent: 1.5,
    allowedWorseFolds: 1,
  });
  expect(screen.queryByRole('spinbutton', { name: 'Alpha (%)' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Miglioramento minimo (%)'), {
    target: { value: '3' },
  });
  fireEvent.change(screen.getByLabelText('Confronto'), {
    target: { value: 'statistical' },
  });
  expect(
    screen.queryByRole('spinbutton', { name: 'Miglioramento minimo (%)' }),
  ).toBeNull();
  expect(payload()).toEqual({
    comparisonMode: 'statistical',
    alpha: 0.05,
    permutations: 200,
    allowedWorseFolds: 1,
  });
  const alpha = screen.getByLabelText('Alpha (%)') as HTMLInputElement;
  expect(alpha.value).toBe('5');
  for (const value of ['0', '100', '-1', '101']) {
    fireEvent.change(alpha, { target: { value } });
    expect(alpha.checkValidity()).toBe(false);
  }
  fireEvent.change(alpha, { target: { value: '2.75' } });
  expect(alpha.checkValidity()).toBe(true);
  expect(payload()).toMatchObject({ alpha: 0.0275 });
  fireEvent.change(screen.getByLabelText('Confronto'), {
    target: { value: 'threshold' },
  });
  expect(payload()).not.toHaveProperty('alpha');
  fireEvent.change(screen.getByLabelText('Confronto'), {
    target: { value: 'statistical' },
  });
  expect(alpha.value).toBe('2.75');
  fireEvent.change(screen.getByLabelText('Confronto'), {
    target: { value: 'threshold' },
  });
  expect(payload()).toMatchObject({ thresholdPercent: 3 });
});

it('uses catalog validation parameters and accepts every strictly positive test fraction below one', () => {
  const catalog: Catalog = {
    metrics: [],
    models: {},
    transformers: [],
    validationMethods: [
      {
        name: 'TrainTestSplit',
        parameters: ['testSize', 'randomSeed'],
        problems: ['regression', 'binary'],
      },
    ],
  };
  render(
    <ValidationFields
      catalog={catalog}
      validation="TrainTestSplit"
      setValidation={vi.fn()}
      problem="regression"
      windows={[]}
      setWindows={vi.fn()}
    />,
  );
  expect(screen.queryByLabelText('Fold')).toBeNull();
  expect(screen.getAllByRole('option')).toHaveLength(1);
  const input = screen.getByLabelText('Frazione di test') as HTMLInputElement;
  for (const value of ['0', '1']) {
    fireEvent.change(input, { target: { value } });
    expect(input.checkValidity()).toBe(false);
  }
  fireEvent.change(input, { target: { value: '0.0001' } });
  expect(input.checkValidity()).toBe(true);
});
