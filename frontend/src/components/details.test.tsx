import { useRef, useState } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';
import { revealInvalidField } from './revealInvalidField';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ExperimentDetailPage } from './ExperimentDetailPage';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { Experiment } from '../types/empiric';

it('allows normal page focus, closes on Escape and restores the opener', async () => {
  const onClose = vi.fn();
  function Fixture() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open details</button>
        <ExperimentDetailPage
          laboratory={null}
          experiment={
            open
              ? ({
                  id: 'queued',
                  launch: {
                    id: 'group',
                    type: 'batch',
                    name: 'Comparison',
                    position: 1,
                    total: 1,
                  },
                  batch: {
                    id: 'batch',
                    sourceConfigurationId: 'tree',
                    targetTransform: null,
                    position: 12,
                    total: 34,
                  },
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
  const close = screen.getByRole('button', { name: 'Torna al laboratorio' });
  await waitFor(() => expect(document.activeElement).toBe(close));
  expect(
    screen.getByRole('region', { name: 'Dettagli esperimento' }).textContent,
  ).toContain('In coda');
  expect(
    screen.getByText('Batch · 12 di 34 esperimenti · Target: Originale'),
  ).toBeTruthy();
  expect(document.body.style.overflow).toBe('');
  const tab = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    cancelable: true,
  });
  close.dispatchEvent(tab);
  expect(tab.defaultPrevented).toBe(false);
  fireEvent.keyDown(close, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(opener);
  expect(document.body.style.overflow).toBe('');
});

it('keeps fold results and removes model and technical sections', () => {
  render(
    <ExperimentDetailPage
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
  expect(screen.getByText('Risultati per fold')).toBeTruthy();
  expect(screen.queryByText('Modelli addestrati')).toBeNull();
  expect(screen.queryByText('Versioni e parametri tecnici')).toBeNull();
});

it('skips nested summaries and hidden controls when wrapping modal focus', async () => {
  function Fixture() {
    const first = useRef<HTMLButtonElement>(null);
    useModalFocus(true, vi.fn(), first);
    return (
      <div role="dialog">
        <button ref={first} aria-label="First">
          First
        </button>
        <button>Last</button>
        <details>
          <summary tabIndex={0}>Outer</summary>
          <details>
            <summary tabIndex={0}>Hidden nested summary</summary>
            <input />
          </details>
        </details>
        <button hidden>Hidden</button>
      </div>
    );
  }
  render(<Fixture />);
  const first = screen.getByLabelText('First');
  await waitFor(() => expect(document.activeElement).toBe(first));
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
  expect(document.activeElement?.textContent).toBe('Outer');
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(document.activeElement).toBe(first);
});

it('opens every containing disclosure before native validation focuses an invalid input', () => {
  render(
    <form onInvalidCapture={revealInvalidField}>
      <details>
        <summary>Step</summary>
        <details>
          <summary>Parameters</summary>
          <input aria-label="Required parameter" required />
        </details>
      </details>
    </form>,
  );
  const input = screen.getByLabelText('Required parameter');
  fireEvent.invalid(input);
  expect(input.closest('details')?.open).toBe(true);
  expect(input.closest('form')?.querySelector('details')?.open).toBe(true);
});

it.each([null, undefined, 'MAE'])(
  'shows HPO parameters with metric %s',
  (metric) => {
    render(
      <ExperimentDetailPage
        laboratory={null}
        onClose={vi.fn()}
        experiment={
          {
            id: 'search',
            labId: 'lab',
            nativeExperimentId: 1,
            description: '',
            error: null,
            createdAt: '2026-10-14T00:00:00Z',
            result: null,
            name: 'Search',
            modelAlgorithm: 'XGBoost',
            status: 'completed',
            configuration: emptyConfiguration(),
            launch: {
              id: 'search',
              type: 'hpo',
              name: 'Search',
              position: 1,
              total: 2,
              primaryMetric: metric,
              combination: { n_estimators: 2 },
            },
          } as Experiment
        }
      />,
    );
    expect(screen.getByText(/"n_estimators":2/)).toBeTruthy();
    expect(screen.queryByText(/Metrica:/)?.textContent ?? '').toBe(
      metric ? `Metrica: ${metric} · {"n_estimators":2}` : '',
    );
  },
);
