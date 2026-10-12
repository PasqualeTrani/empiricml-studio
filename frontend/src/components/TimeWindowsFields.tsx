import { useEffect, useRef } from 'react';

export interface TimeWindow {
  id: string;
  trainStart: string;
  trainEnd: string;
  validationStart: string;
  validationEnd: string;
}

export function emptyTimeWindow(): TimeWindow {
  return {
    id: crypto.randomUUID(),
    trainStart: '',
    trainEnd: '',
    validationStart: '',
    validationEnd: '',
  };
}

export function windowPayload(validation: string, windows: TimeWindow[]) {
  return validation === 'TimeSeriesSplit'
    ? {
        windows: windows.map((window) => [
          window.trainStart,
          window.trainEnd,
          window.validationStart,
          window.validationEnd,
        ]),
      }
    : {};
}

function windowErrors(window: TimeWindow) {
  return {
    trainStart: '',
    trainEnd:
      window.trainStart &&
      window.trainEnd &&
      window.trainEnd <= window.trainStart
        ? 'La fine del training deve essere successiva all’inizio.'
        : '',
    validationStart:
      window.trainEnd &&
      window.validationStart &&
      window.validationStart < window.trainEnd
        ? 'La validazione deve iniziare alla fine del training o dopo.'
        : '',
    validationEnd:
      window.validationStart &&
      window.validationEnd &&
      window.validationEnd <= window.validationStart
        ? 'La fine della validazione deve essere successiva all’inizio.'
        : '',
  };
}

export function TimeWindowsFields({
  windows,
  onChange,
}: {
  windows: TimeWindow[];
  onChange: (windows: TimeWindow[]) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const focusId = useRef<string | null>(null);
  useEffect(() => {
    if (focusId.current) {
      container.current
        ?.querySelector<HTMLInputElement>(
          `[data-window-id="${focusId.current}"] input`,
        )
        ?.focus();
      focusId.current = null;
    }
  }, [windows]);
  return (
    <div ref={container}>
      <p>Inizio incluso, fine esclusa</p>
      {windows.map((window, index) => {
        const errors = windowErrors(window);
        return (
          <fieldset key={window.id} data-window-id={window.id}>
            <legend>Finestra {index + 1}</legend>
            <div className="time-window-ranges">
              {(
                [
                  ['Training', 'trainStart', 'trainEnd'],
                  ['Validazione', 'validationStart', 'validationEnd'],
                ] as const
              ).map(([title, start, end]) => (
                <fieldset key={title} className="time-window-range">
                  <legend>{title}</legend>
                  {(
                    [
                      ['Inizio', start],
                      ['Fine', end],
                    ] as const
                  ).map(([label, key]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="date"
                        min="0001-01-01"
                        max="9999-12-31"
                        required
                        value={window[key]}
                        ref={(input) => {
                          input?.setCustomValidity(errors[key]);
                        }}
                        onChange={(event) =>
                          onChange(
                            windows.map((current) =>
                              current.id === window.id
                                ? { ...current, [key]: event.target.value }
                                : current,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <button
              type="button"
              disabled={windows.length === 1}
              aria-label={`Rimuovi finestra ${index + 1}`}
              onClick={() => {
                focusId.current =
                  windows[index + 1]?.id ?? windows[index - 1]?.id;
                onChange(windows.filter((current) => current.id !== window.id));
              }}
            >
              Rimuovi finestra
            </button>
          </fieldset>
        );
      })}
      <button
        type="button"
        onClick={() => {
          const window = emptyTimeWindow();
          focusId.current = window.id;
          onChange([...windows, window]);
        }}
      >
        + Aggiungi finestra
      </button>
    </div>
  );
}
