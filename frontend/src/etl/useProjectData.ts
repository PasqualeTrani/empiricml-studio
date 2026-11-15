import type { Datascript, DatascriptSummary } from '../datascripts/types';
import { useCallback, useEffect, useState } from 'react';
import { api, post } from '../api';
import type { Dashboard, Summary } from '../dashboard/types';
import type { Connector, ConnectorCatalog, Etl, ProjectDataset } from './types';

export type DataSubTab =
  | 'connections'
  | 'datascripts'
  | 'datasets'
  | 'etl'
  | 'dashboard';

export interface ProjectDataProps {
  projectId: string;
  initialSubTab?: DataSubTab;
  onOpen: (etl: Etl) => void;
  onOpenDashboard?: (dashboard: Dashboard) => void;
  onRefresh?: () => void | Promise<void>;
}

export function useProjectData({
  projectId,
  initialSubTab = 'connections',
  onOpen,
  onRefresh,
}: ProjectDataProps) {
  const [subTab, setSubTab] = useState<DataSubTab>(initialSubTab);
  const [datascriptError, setDatascriptError] = useState('');
  const [datascripts, setDatascripts] = useState<DatascriptSummary[]>([]);
  const [editingDatascript, setEditingDatascript] = useState<Datascript | null>(
    null,
  );
  const [creatingDatascript, setCreatingDatascript] = useState(false);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const [dashboards, setDashboards] = useState<Summary[]>([]);
  const [creatingDashboard, setCreatingDashboard] = useState(false);
  const [etls, setEtls] = useState<Etl[]>([]);
  const [catalog, setCatalog] = useState<ConnectorCatalog[]>([]);
  const [editingConnector, setEditingConnector] = useState<
    Connector | 'new' | null
  >(null);
  const [editingDataset, setEditingDataset] = useState<ProjectDataset | null>(
    null,
  );
  const [deleting, setDeleting] = useState<{
    id: string;
    name: string;
    type: 'connettore' | 'Dataset' | 'ETL' | 'dashboard' | 'Datascript';
  } | null>(null);
  const [statuses, setStatuses] = useState<Record<string, 'active' | 'error'>>(
    {},
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  const loadCatalog = useCallback(() => {
    void api<ConnectorCatalog[]>('/connector-catalog')
      .then(setCatalog)
      .catch((failure) => setError(String(failure)));
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useProjectResources(projectId, revision, {
    setConnectors,
    setDatasets,
    setEtls,
    setDashboards,
    setDatascripts,
    setError,
  });

  async function createEtl() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await post<Etl>(`/projects/${projectId}/etls`, {
        name: 'Nuovo ETL',
      });
      onOpen(created);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }

  function closeConnector() {
    setEditingConnector(null);
  }

  function connectorTested(id: string, status: 'active' | 'error') {
    setStatuses((prev) => ({ ...prev, [id]: status }));
  }

  function connectorSaved() {
    setEditingConnector(null);
    setRevision((r) => r + 1);
    void onRefresh?.();
  }

  function closeDataset() {
    setEditingDataset(null);
  }

  function datasetRefreshed() {
    setRevision((r) => r + 1);
    void onRefresh?.();
  }

  function openDatasetEtl(etl: Etl) {
    setEditingDataset(null);
    onOpen(etl);
  }

  function datasetSaved() {
    setEditingDataset(null);
    setRevision((r) => r + 1);
    void onRefresh?.();
  }

  function cancelDeletion() {
    setDeleting(null);
  }

  async function confirmDeletion() {
    if (!deleting) return;
    await api(`/records/${deleting.id}`, { method: 'DELETE' });
    setDeleting(null);
    setRevision((r) => r + 1);
    await onRefresh?.();
  }

  const counts: Record<DataSubTab, number> = {
    connections: connectors.length,
    datascripts: datascripts.length,
    datasets: datasets.length,
    etl: etls.length,
    dashboard: dashboards.length,
  };

  const activeDataset = editingDataset
    ? datasets.find((d) => d.id === editingDataset.id) || editingDataset
    : undefined;

  async function openDatascript(id: string) {
    try {
      setDatascriptError('');
      setEditingDatascript(await api<Datascript>(`/datascripts/${id}`));
    } catch (failure) {
      setError(String(failure));
    }
  }

  return {
    datascriptError,
    setDatascriptError,
    datascripts,
    editingDatascript,
    setEditingDatascript,
    creatingDatascript,
    setCreatingDatascript,
    openDatascript,
    dashboards,
    creatingDashboard,
    setCreatingDashboard,
    projectId,
    onOpen,
    subTab,
    setSubTab,
    connectors,
    datasets,
    etls,
    catalog,
    editingConnector,
    setEditingConnector,
    editingDataset,
    setEditingDataset,
    deleting,
    setDeleting,
    statuses,
    error,
    busy,
    createEtl,
    counts,
    activeDataset,
    closeConnector,
    connectorTested,
    connectorSaved,
    closeDataset,
    datasetRefreshed,
    openDatasetEtl,
    datasetSaved,
    cancelDeletion,
    confirmDeletion,
  };
}

function useProjectResources(
  projectId: string,
  revision: number,
  {
    setConnectors,
    setDatasets,
    setEtls,
    setDashboards,
    setDatascripts,
    setError,
  }: {
    setConnectors: (items: Connector[]) => void;
    setDatasets: (items: ProjectDataset[]) => void;
    setEtls: (items: Etl[]) => void;
    setDashboards: (items: Summary[]) => void;
    setDatascripts: (items: DatascriptSummary[]) => void;
    setError: (message: string) => void;
  },
) {
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refreshAll() {
      if (loading) return;
      loading = true;
      try {
        const opts = { signal: controller.signal };
        const [c, d, e, dashboards, scripts] = await Promise.all([
          api<Connector[]>(`/projects/${projectId}/connectors`, opts),
          api<ProjectDataset[]>(`/projects/${projectId}/datasets`, opts),
          api<Etl[]>(`/projects/${projectId}/etls`, opts),
          api<Summary[]>(`/projects/${projectId}/dashboards`, opts),
          api<DatascriptSummary[]>(`/projects/${projectId}/datascripts`, opts),
        ]);
        if (!controller.signal.aborted) {
          setConnectors(c);
          setDatasets(d);
          setEtls(e);
          setDashboards(dashboards);
          setDatascripts(scripts);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(String(failure));
      } finally {
        loading = false;
      }
    }
    void refreshAll();
    const timer = setInterval(() => void refreshAll(), 1500);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [
    projectId,
    revision,
    setConnectors,
    setDatasets,
    setEtls,
    setDashboards,
    setDatascripts,
    setError,
  ]);
}
