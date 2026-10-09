import { Catalog, Configuration } from '../types/empiric';

export function ModelChoice({
  catalog,
  config,
  change,
  dismissed,
  onDismiss,
}: {
  catalog: Catalog | null;
  config: Configuration;
  change: (values: Partial<Configuration>) => void;
  dismissed: boolean;
  onDismiss: () => void;
}) {
  const suggestions =
    catalog?.modelMetadata?.[config.modelAlgorithm]?.suggestedSteps || [];
  return (
    <>
      <label>
        Modello
        <select
          value={config.modelAlgorithm}
          onChange={(event) => {
            const modelAlgorithm = event.target.value;
            change({
              modelAlgorithm,
              hyperparameters: {},
              earlyStopping:
                config.earlyStopping &&
                !!catalog?.modelMetadata?.[modelAlgorithm]?.earlyStopping,
            });
          }}
        >
          {Object.keys(catalog?.models || {}).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <p>
        I campi vuoti usano i valori predefiniti nativi. In LightGBM,
        subsample_freq=0 disattiva il campionamento delle righe.
      </p>
      <p>
        I dizionari class_weight usano le classi codificate 0 e 1; la seconda
        classe in ordine alfabetico delle etichette è positiva. Kernel e
        distanze precomputed non sono supportati.
      </p>
      {config.modelAlgorithm === 'SVM' && (
        <p>
          Per la classificazione SVC usa probability=True: richiede
          addestramento aggiuntivo per la calibrazione ed è deprecato in
          scikit-learn 1.9.1.
        </p>
      )}
      {config.modelAlgorithm === 'MLP' && (
        <p>
          MLP usa early_stopping=False. Sono configurabili i criteri nativi di
          convergenza, senza validazione interna.
        </p>
      )}
      {!!suggestions.length && (
        <aside aria-label="Preparazione suggerita">
          <p>
            Sequenza delle baseline:{' '}
            {suggestions.map((step) => step.transformer).join(' → ')}. I
            transformer nativi EmpiricML non garantiscono equivalenza numerica
            con scikit-learn. Seleziona le feature di ogni passaggio.
          </p>
          {config.steps.length > 0 ? (
            <p>
              La pipeline contiene già passaggi: puoi configurare manualmente
              questa sequenza.
            </p>
          ) : (
            !dismissed && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    change({
                      steps: suggestions.map((step) => ({
                        ...structuredClone(step),
                        id: crypto.randomUUID(),
                      })),
                    })
                  }
                >
                  Inserisci passaggi suggeriti
                </button>
                <button type="button" onClick={onDismiss}>
                  Configuro manualmente
                </button>
              </>
            )
          )}
        </aside>
      )}
    </>
  );
}
