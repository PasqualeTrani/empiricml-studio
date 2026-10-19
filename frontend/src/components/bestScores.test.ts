import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { bestScores } from './nativeResults';
import { NativeTable } from '../types/empiric';

const table = (rows: Record<string, unknown>[]): NativeTable =>
  ({
    columns: [
      { name: 'experiment_id', type: 'Int64' },
      { name: 'cv_mean_score', type: 'Float64' },
    ],
    rows,
  }) as unknown as NativeTable;

describe('bestScores', () => {
  it('returns the minimum for minimize metrics and ignores missing values', () => {
    const best = bestScores(
      table([
        { experiment_id: 1, cv_mean_score: 0.5 },
        { experiment_id: 2, cv_mean_score: null },
        { experiment_id: 3, cv_mean_score: 0.2 },
        { experiment_id: 4, cv_mean_score: Number.NaN },
      ]),
      ['RMSE'],
      [true],
    );
    expect(best).toEqual({ cv_mean_score: 0.2 });
  });

  it('returns the maximum for maximize metrics', () => {
    const best = bestScores(
      table([
        { experiment_id: 1, cv_mean_score: 0.5 },
        { experiment_id: 2, cv_mean_score: 0.9 },
      ]),
      ['Accuracy'],
      [false],
    );
    expect(best).toEqual({ cv_mean_score: 0.9 });
  });

  it('returns null for columns without finite values', () => {
    const best = bestScores(
      table([{ experiment_id: 1, cv_mean_score: null }]),
      ['RMSE'],
      [true],
    );
    expect(best).toEqual({ cv_mean_score: null });
  });
});
