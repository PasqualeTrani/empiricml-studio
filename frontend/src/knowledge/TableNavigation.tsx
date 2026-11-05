import { useState } from 'react';
import { SEGMENT_ROWS, type SnapshotGridState } from './useSnapshotGrid';

export function TableNavigation({ grid }: { grid: SnapshotGridState }) {
  const [jump, setJump] = useState('1');
  return (
    <nav aria-label="Navigazione tabella">
      <span>
        {grid.counts.rows} righe · {grid.counts.columns} colonne
      </span>
      <label>
        Vai alla riga
        <input
          type="number"
          min={1}
          max={grid.counts.rows || 1}
          value={jump}
          onChange={(event) => setJump(event.target.value)}
        />
      </label>
      <button type="button" onClick={() => grid.jumpTo(Number(jump) - 1)}>
        Vai
      </button>
      {grid.counts.rows > SEGMENT_ROWS && (
        <>
          <button
            type="button"
            disabled={grid.segment === 0}
            onClick={() => grid.jumpTo(grid.segment - SEGMENT_ROWS)}
          >
            Segmento precedente
          </button>
          <button
            type="button"
            disabled={grid.segment + SEGMENT_ROWS >= grid.counts.rows}
            onClick={() => grid.jumpTo(grid.segment + SEGMENT_ROWS)}
          >
            Segmento successivo
          </button>
        </>
      )}
    </nav>
  );
}
