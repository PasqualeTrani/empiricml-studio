import { useSyncExternalStore } from 'react';
import type { ProjectDataset, Etl, EtlJob } from '../etl/types';
import type { Datascript } from '../datascripts/types';
import { createRun } from '../datascripts/createRun';
import { api } from '../api';
import type { ProjectFile } from '../files/types';

export type Presentation = {
  status: 'loading' | 'ready' | 'error';
  error?: string;
};
export type Upload = ProjectFile & Presentation & { file?: File };
type Generation = {
  dataset: ProjectDataset;
  presentation: Presentation;
  jobId?: string;
};

// Application-owned operations outlive collection and editor mounts. Server jobs
// remain authoritative once the collection poll observes their accepted ID.
export class ResourceOperations {
  private listeners = new Set<() => void>();
  private version = 0;
  uploads = new Map<string, Upload[]>();
  generations = new Map<string, Generation>();
  etls = new Map<string, Etl>();
  private removedFiles = new Set<string>();
  private removedResources = new Set<string>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.version;
  private changed() {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }
  get browserBusy() {
    return (
      [...this.uploads.values()]
        .flat()
        .some((item) => item.status === 'loading') ||
      [...this.generations.values()].some(
        (item) => item.presentation.status === 'loading' && !item.jobId,
      )
    );
  }
  upload(projectId: string, files: File[]) {
    const entries = files.map(
      (file): Upload => ({
        id: `upload-${crypto.randomUUID()}`,
        projectId,
        name: file.name,
        size: file.size,
        createdAt: '',
        status: 'loading',
        file,
      }),
    );
    this.uploads.set(projectId, [
      ...(this.uploads.get(projectId) || []),
      ...entries,
    ]);
    this.changed();
    entries.forEach((entry) => {
      void this.sendFile(entry);
    });
  }
  private replaceUpload(entry: Upload, next?: Upload) {
    this.uploads.set(
      entry.projectId,
      (this.uploads.get(entry.projectId) || []).flatMap((item) =>
        item.id === entry.id ? (next ? [next] : []) : [item],
      ),
    );
    this.changed();
  }
  removeUpload(entry: Upload) {
    this.removedFiles.add(entry.id);
    this.replaceUpload(entry);
  }
  reconcileFiles(server: ProjectFile[]) {
    for (const item of server) {
      const local = this.uploads
        .get(item.projectId)
        ?.find((entry) => entry.id === item.id);
      if (local?.status === 'ready') this.replaceUpload(local);
    }
  }
  retryUpload(entry: Upload) {
    const current = this.uploads
      .get(entry.projectId)
      ?.find((item) => item.id === entry.id);
    if (current?.status !== 'error') return;
    const next = { ...current, status: 'loading' as const, error: undefined };
    this.replaceUpload(current, next);
    void this.sendFile(next);
  }
  private async sendFile(entry: Upload) {
    try {
      if (entry.size > 256 * 1024 * 1024)
        throw new Error('Il file supera 256 MiB.');
      const body = new FormData();
      body.set('file', entry.file!);
      const item = await api<ProjectFile>(
        `/projects/${entry.projectId}/files/upload`,
        { method: 'POST', body },
      );
      this.replaceUpload(entry, {
        ...item,
        projectId: entry.projectId,
        status: 'ready',
      });
    } catch (error) {
      this.replaceUpload(entry, {
        ...entry,
        status: 'error',
        error: `${entry.name}: ${String(error)}`,
      });
    }
  }
  files(projectId: string, server: ProjectFile[]): Upload[] {
    const local = this.uploads.get(projectId) || [];
    return [
      ...server
        .filter(
          (item) =>
            !this.removedFiles.has(item.id) &&
            !local.some((entry) => entry.id === item.id),
        )
        .map((item): Upload => ({ ...item, status: 'ready' })),
      ...local,
    ];
  }
  async generate(dataset: ProjectDataset, script?: Datascript) {
    if (this.presentation(dataset).status === 'loading') return;
    this.generations.set(dataset.id, {
      dataset,
      presentation: { status: 'loading' },
    });
    this.changed();
    try {
      if (!script) {
        const latest = await api<ProjectDataset>(
          `/project-datasets/${dataset.id}`,
        );
        if (['queued', 'running'].includes(latest.operation?.status || '')) {
          this.generations.set(dataset.id, {
            dataset: latest,
            jobId: latest.operation!.id,
            presentation: { status: 'loading' },
          });
          this.changed();
          return;
        }
      }
      const producer =
        script ||
        (await api<Datascript>(`/datascripts/${dataset.source.datascriptId}`));
      const job = await createRun(producer);
      this.generations.set(dataset.id, {
        dataset,
        jobId: job.id,
        presentation: { status: 'loading' },
      });
    } catch (error) {
      this.generations.set(dataset.id, {
        dataset,
        presentation: { status: 'error', error: String(error) },
      });
    }
    this.changed();
  }
  acceptEtl(etl: Etl, dataset: ProjectDataset, job: EtlJob) {
    this.etls.set(etl.id, etl);
    this.generations.set(dataset.id, {
      dataset,
      jobId: job.id,
      presentation: { status: 'loading' },
    });
    this.changed();
  }
  reconcile(datasets: ProjectDataset[], etls: Etl[]) {
    let changed = false;
    for (const dataset of datasets) {
      const local = this.generations.get(dataset.id);
      if (
        local &&
        ((local.jobId && local.jobId === dataset.operation?.id) ||
          (local.presentation.status === 'error' &&
            dataset.operation &&
            dataset.operation.id !== local.dataset.operation?.id))
      ) {
        this.generations.delete(dataset.id);
        changed = true;
      }
    }
    for (const etl of etls) {
      const local = this.etls.get(etl.id);
      if (
        local &&
        etl.name === local.name &&
        etl.description === local.description
      ) {
        this.etls.delete(etl.id);
        changed = true;
      }
    }
    if (changed) this.changed();
  }
  removeResource(id: string) {
    this.removedResources.add(id);
    this.generations.delete(id);
    this.etls.delete(id);
    for (const [datasetId, entry] of this.generations) {
      if (entry.dataset.source.etlId === id) this.generations.delete(datasetId);
    }
    this.changed();
  }
  datasets(projectId: string, server: ProjectDataset[]) {
    const local = [...this.generations.values()]
      .map((entry) => entry.dataset)
      .filter(
        (item) =>
          item.projectId === projectId &&
          !server.some((record) => record.id === item.id),
      );
    return [...server, ...local].filter(
      (item) => !this.removedResources.has(item.id),
    );
  }
  etlRows(projectId: string, server: Etl[]) {
    const local = [...this.etls.values()].filter(
      (item) => item.projectId === projectId,
    );
    return [
      ...server.filter(
        (item) =>
          !this.removedResources.has(item.id) &&
          !local.some((entry) => entry.id === item.id),
      ),
      ...local,
    ];
  }
  presentation(dataset?: ProjectDataset): Presentation {
    if (!dataset) return { status: 'ready' };
    const local = this.generations.get(dataset.id);
    if (local) return local.presentation;
    const operation = dataset.operation;
    if (['queued', 'running'].includes(operation?.status || ''))
      return { status: 'loading' };
    if (['failed', 'interrupted'].includes(operation?.status || ''))
      return {
        status: 'error',
        error: operation?.error || 'Esecuzione interrotta.',
      };
    return { status: 'ready' };
  }
}

export const resourceOperations = new ResourceOperations();
export function useResourceOperations() {
  useSyncExternalStore(
    resourceOperations.subscribe,
    resourceOperations.snapshot,
  );
  return resourceOperations;
}
