import { ReadModeSelect } from '../etl/DatasetSettings';
import { FormulaEditor } from './FormulaEditor';
import { NumberField } from './Fields';
import { datasetUses, fits } from './model';
import { Filters } from './Filters';
import type { Definition, Page, Source } from './types';

const presets = {
  '16:9': [1280, 720],
  '4:3': [1200, 900],
  'A4 verticale': [794, 1123],
  'A4 orizzontale': [1123, 794],
};
export function PageSettings({
  definition,
  page,
  sources,
  onChange,
  onError,
}: {
  definition: Definition;
  page: Page;
  sources: Source[];
  onChange: (definition: Definition) => void;
  onError: (error: string) => void;
}) {
  function updatePage(update: Partial<Page>) {
    const next = { ...page, ...update };
    if (!next.items.every((item) => fits(next, item))) {
      onError(
        'Il formato scelto non contiene tutti gli elementi. Spostali o abilita lo scorrimento.',
      );
      return;
    }
    onChange({
      ...definition,
      pages: definition.pages.map((p) => (p.id === page.id ? next : p)),
    });
  }
  const enabledSources = sources.filter((s) =>
    definition.datasetIds.includes(s.id),
  );
  return (
    <aside className="dashboard-inspector" aria-label="Impostazioni dashboard">
      <h2>Pagina e dati</h2>
      <label>
        Nome pagina
        <input
          value={page.title}
          onChange={(e) => updatePage({ title: e.target.value || 'Pagina' })}
        />
      </label>
      <label>
        Formato
        <select
          value=""
          onChange={(e) => {
            const size = presets[e.target.value as keyof typeof presets];
            if (size) updatePage({ width: size[0], height: size[1] });
          }}
        >
          <option value="">
            Personalizzato ({page.width} × {page.height})
          </option>
          {Object.keys(presets).map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <NumberField
        label="Larghezza"
        value={page.width}
        min={400}
        max={4000}
        onChange={(width) => updatePage({ width })}
      />
      <NumberField
        label="Altezza"
        value={page.height}
        min={200}
        max={6000}
        onChange={(height) => updatePage({ height })}
      />
      <label>
        <input
          type="checkbox"
          checked={page.scroll}
          onChange={(e) => updatePage({ scroll: e.target.checked })}
        />
        Scorrimento verticale
      </label>
      <fieldset>
        <legend>Dataset abilitati</legend>
        {sources.map((source) => {
          const uses = datasetUses(definition, source.id),
            enabled = definition.datasetIds.includes(source.id);
          return (
            <div key={source.id}>
              <label>
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={
                    enabled &&
                    (uses.length > 0 || definition.datasetIds.length === 1)
                  }
                  onChange={() =>
                    onChange({
                      ...definition,
                      datasetIds: enabled
                        ? definition.datasetIds.filter((id) => id !== source.id)
                        : [...definition.datasetIds, source.id],
                    })
                  }
                />
                {source.name}
              </label>
              <DatasetReadMode
                definition={definition}
                identifier={source.id}
                onChange={onChange}
              />
              {enabled && uses.length > 0 && (
                <small>Utilizzato da: {uses.join(', ')}</small>
              )}
            </div>
          );
        })}
      </fieldset>
      <Filters
        label="Filtri iniziali dashboard"
        value={definition.filters}
        sources={enabledSources}
        formulas={definition.formulas}
        onChange={(filters) => onChange({ ...definition, filters })}
      />
      <Filters
        label="Filtri iniziali pagina"
        value={page.filters}
        sources={enabledSources}
        formulas={definition.formulas}
        onChange={(filters) => updatePage({ filters })}
      />
      <FormulaEditor
        definition={definition}
        sources={enabledSources}
        onChange={onChange}
      />
    </aside>
  );
}

function DatasetReadMode({
  definition,
  identifier,
  onChange,
}: {
  definition: Definition;
  identifier: string;
  onChange: (definition: Definition) => void;
}) {
  if (!definition.datasetIds.includes(identifier)) return null;
  return (
    <ReadModeSelect
      value={definition.readModes?.[identifier] || 'latest'}
      onChange={(mode) =>
        onChange({
          ...definition,
          readModes: { ...definition.readModes, [identifier]: mode },
        })
      }
    />
  );
}
