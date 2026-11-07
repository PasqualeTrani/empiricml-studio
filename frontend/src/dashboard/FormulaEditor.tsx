import { ChoiceField } from './Fields';
import { useState } from 'react';
import type { Definition, Formula, Source } from './types';

export function FormulaEditor({
  definition,
  sources,
  onChange,
}: {
  definition: Definition;
  sources: Source[];
  onChange: (value: Definition) => void;
}) {
  const [formula, setFormula] = useState<Formula>({
    datasetId: definition.datasetIds[0],
    name: '',
    expression: '',
    kind: 'row',
  });
  return (
    <details>
      <summary>Formule ({definition.formulas.length})</summary>
      {definition.formulas.map((f, i) => (
        <div key={i}>
          <button onClick={() => setFormula(f)}>{f.name}</button>
          <code>{f.expression}</code>
          <button
            onClick={() =>
              onChange({
                ...definition,
                formulas: definition.formulas.filter((_, n) => n !== i),
              })
            }
          >
            Rimuovi {f.name}
          </button>
        </div>
      ))}
      <label>
        Dataset formula
        <select
          value={formula.datasetId}
          onChange={(e) =>
            setFormula({ ...formula, datasetId: e.target.value })
          }
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Nome formula
        <input
          value={formula.name}
          onChange={(e) => setFormula({ ...formula, name: e.target.value })}
        />
      </label>
      <ChoiceField
        label="Tipo formula"
        value={formula.kind}
        options={[
          ['row', 'Per riga'],
          ['aggregate', 'Misura aggregata'],
        ]}
        onChange={(kind) => setFormula({ ...formula, kind })}
      />
      <label>
        Espressione
        <textarea
          value={formula.expression}
          onChange={(e) =>
            setFormula({ ...formula, expression: e.target.value })
          }
          placeholder={'col("revenue") / col("quantity")'}
        />
      </label>
      <p className="text-xs">
        col("colonna"), ref("formula"), + − * /, abs, round, sqrt, log,
        coalesce. Misure: rows(), count, distinct, sum, mean, min, max, median,
        std.
      </p>
      <button
        disabled={!formula.name || !formula.expression}
        onClick={() =>
          onChange({
            ...definition,
            formulas: [
              ...definition.formulas.filter(
                (f) =>
                  f.name !== formula.name || f.datasetId !== formula.datasetId,
              ),
              formula,
            ],
          })
        }
      >
        Salva formula
      </button>
    </details>
  );
}
