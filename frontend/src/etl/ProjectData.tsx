import { useCallback, useEffect, useState } from 'react';
import { api, post } from '../api';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import {
  accessLocalFolder,
  cancelledPicker,
  isBrowserConnector,
} from './localFiles';
import { ConnectorForm } from './ConnectorForm';
import type { Connector, ConnectorCatalog, Etl, EtlJob } from './types';

export function ProjectData({
  projectId,
  section,
  onOpen,
  onRefresh,
}: {
  projectId: string;
  section: 'etls' | 'connectors';
  onOpen: (etl: Etl) => void;
  onRefresh?: () => void | Promise<void>;
}) {
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [etls, setEtls] = useState<Etl[]>([]);
  const [catalog, setCatalog] = useState<ConnectorCatalog[]>([]);
  const [editing, setEditing] = useState<Connector | 'new' | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<EtlJob | null>(null);
  const loadResources = useCallback(
    () =>
      Promise.all([
        api<Connector[]>(`/projects/${projectId}/connectors`),
        api<Etl[]>(`/projects/${projectId}/etls`),
        api<ConnectorCatalog[]>('/connector-catalog'),
      ]),
    [projectId],
  );
  const applyResources = useCallback(
    ([c, e, list]: [Connector[], Etl[], ConnectorCatalog[]]) => {
      setConnectors(c);
      setEtls(e);
      setCatalog(list);
    },
    [],
  );
  async function refresh() {
    applyResources(await loadResources());
  }
  useEffect(() => {
    let active = true;
    void loadResources()
      .then((resources) => {
        if (active) applyResources(resources);
      })
      .catch((failure) => {
        if (active) setError(String(failure));
      });
    return () => {
      active = false;
    };
  }, [loadResources, applyResources]);
  useEffect(() => {
    if (!test || !['queued', 'running'].includes(test.status)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api<EtlJob>(`/jobs/${test.id}`, { signal: controller.signal })
        .then(setTest)
        .catch((failure) => {
          if (!controller.signal.aborted) setError(String(failure));
        });
    }, 1000);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [test]);
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (failure) {
      if (!cancelledPicker(failure)) setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="etl-project-section">
      <header>
        <h2>
          {section === 'etls'
            ? `ETL (${etls.length})`
            : `Connettori (${connectors.length})`}
        </h2>
        <button
          className="primary-action"
          disabled={busy}
          onClick={() => {
            if (section === 'connectors') setEditing('new');
            else
              void action(async () =>
                onOpen(
                  await post<Etl>(`/projects/${projectId}/etls`, {
                    name: 'Nuovo ETL',
                  }),
                ),
              );
          }}
        >
          {section === 'etls' ? '+ Nuovo ETL' : '+ Nuovo connettore'}
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {test && (
        <p role="status">
          Verifica connessione: {test.status}{' '}
          {test.error ||
            (test.result && 'message' in test.result
              ? test.result.message
              : '')}
        </p>
      )}
      <div className="etl-resource-grid">
        {(section === 'etls' ? etls : connectors).map((item) => (
          <article key={item.id}>
            <h3>{item.name}</h3>
            {item.description && <p>{item.description}</p>}
            {'filename' in item && (
              <p>
                {item.filename}
                {!item.latestDatasetId && ' · Nessun risultato disponibile'}
              </p>
            )}
            <div className="etl-actions">
              {'definition' in item ? (
                <button onClick={() => onOpen(item)}>Apri editor</button>
              ) : (
                <>
                  <button onClick={() => setEditing(item)}>Modifica</button>
                  <button
                    disabled={
                      busy ||
                      (!!test && ['queued', 'running'].includes(test.status))
                    }
                    onClick={() =>
                      void action(async () => {
                        if (isBrowserConnector(item)) {
                          await accessLocalFolder(item.configuration);
                          setTest({
                            id: item.id,
                            status: 'completed',
                            error: null,
                            createdAt: new Date().toISOString(),
                            result: {
                              message:
                                'Accesso alla cartella del PC verificato',
                            },
                          });
                        } else
                          setTest(
                            await post<EtlJob>(
                              `/connectors/${item.id}/tests`,
                              {},
                            ),
                          );
                      })
                    }
                  >
                    Verifica connessione
                  </button>
                </>
              )}
              <button onClick={() => setDeleting(item)}>Elimina</button>
              {'latestDatasetId' in item && item.latestDatasetId && (
                <a href={`/api/v1/datasets/${item.latestDatasetId}/download`}>
                  Scarica ultimo Parquet
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <ConnectorForm
          projectId={projectId}
          catalog={catalog}
          initial={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
            void onRefresh?.();
          }}
        />
      )}
      <ConfirmDeleteModal
        isOpen={!!deleting}
        itemName={deleting?.name || ''}
        itemType={section === 'etls' ? 'ETL' : 'connettore'}
        title="Elimina risorsa"
        warningMessage="Le dipendenze in uso impediscono la cancellazione."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await api(`/records/${deleting.id}`, { method: 'DELETE' });
          setDeleting(null);
          await refresh();
          await onRefresh?.();
        }}
      />
    </section>
  );
}
