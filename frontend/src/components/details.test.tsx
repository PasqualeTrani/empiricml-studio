import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ModelDetailModal } from './ModelDetailModal';
import { emptyConfiguration } from './CreateExperimentModal';
import { Experiment } from '../types/empiric';

it('traps keyboard focus, closes on Escape and restores the opener', async () => {
  const onClose = vi.fn();
  function Fixture() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open details</button>
        <ModelDetailModal
          laboratory={null}
          experiment={
            open
              ? ({
                  id: 'queued',
                  name: 'Queued model',
                  modelAlgorithm: 'XGBoost',
                  status: 'queued',
                  nativeExperimentId: null,
                  configuration: emptyConfiguration(),
                  result: null,
                } as Experiment)
              : null
          }
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        />
      </>
    );
  }
  render(<Fixture />);
  const opener = screen.getByRole('button', { name: 'Open details' });
  opener.focus();
  fireEvent.click(opener);
  const close = screen.getByRole('button', { name: 'Chiudi' });
  await waitFor(() => expect(document.activeElement).toBe(close));
  expect(screen.getByRole('dialog').textContent).toContain('In coda');
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.keyDown(close, { key: 'Tab' });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(opener);
  expect(document.body.style.overflow).toBe('');
});

it('shows dashes when fitted and best iterations are not applicable', () => {
  render(
    <ModelDetailModal
      laboratory={null}
      onClose={vi.fn()}
      experiment={
        {
          id: 'linear',
          labId: 'lab',
          nativeExperimentId: 1,
          description: '',
          error: null,
          createdAt: '2026-10-08T00:00:00Z',
          name: 'Linear model',
          modelAlgorithm: 'LinearRegression',
          status: 'completed',
          configuration: emptyConfiguration(),
          result: {
            details: { columns: [], rows: [] },
            versions: {},
            classes: null,
            folds: [
              {
                fold: 1,
                fittedIterations: null,
                bestIteration: null,
                effectiveParameters: {},
              },
            ],
          },
        } as Experiment
      }
    />,
  );
  expect(screen.getAllByRole('cell', { name: '—' })).toHaveLength(2);
});
