export function LiteralField({
  value,
  onChange,
}: {
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const type =
    value === null ? 'null' : Array.isArray(value) ? 'list' : typeof value;
  return (
    <div className="etl-literal">
      <select
        aria-label="Tipo valore"
        value={type}
        onChange={(event) =>
          onChange(
            (
              {
                string: '',
                number: 0,
                boolean: false,
                null: null,
                list: [],
              } as Record<string, unknown>
            )[event.target.value],
          )
        }
      >
        <option value="string">Testo</option>
        <option value="number">Numero</option>
        <option value="boolean">Booleano</option>
        <option value="null">Null</option>
        <option value="list">Lista</option>
      </select>
      {type === 'boolean' ? (
        <select
          aria-label="Valore"
          value={String(value)}
          onChange={(event) => onChange(event.target.value === 'true')}
        >
          <option>false</option>
          <option>true</option>
        </select>
      ) : type === 'list' ? (
        <LiteralList value={value as unknown[]} onChange={onChange} />
      ) : (
        type !== 'null' && (
          <input
            aria-label="Valore"
            type={type === 'number' ? 'number' : 'text'}
            step="any"
            value={String(value ?? '')}
            onChange={(event) =>
              onChange(
                type === 'number'
                  ? Number(event.target.value)
                  : event.target.value,
              )
            }
          />
        )
      )}
    </div>
  );
}

function LiteralList({
  value,
  onChange,
}: {
  value: unknown[];
  onChange: (value: unknown) => void;
}) {
  return (
    <div>
      {(value as unknown[]).map((item, index) => (
        <div key={index}>
          <LiteralField
            value={item}
            onChange={(next) =>
              onChange(
                (value as unknown[]).map((entry, position) =>
                  position === index ? next : entry,
                ),
              )
            }
          />
          <button
            type="button"
            onClick={() =>
              onChange(
                (value as unknown[]).filter(
                  (_, position) => position !== index,
                ),
              )
            }
          >
            Rimuovi valore
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...(value as unknown[]), ''])}
      >
        Aggiungi valore
      </button>
    </div>
  );
}
