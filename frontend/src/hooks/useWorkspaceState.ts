import { useState, useEffect, useCallback, useRef } from 'react';
import { Experiment, Project } from '../types/empiric';
import { api } from '../api';
import { ToastMessage } from '../components/Toast';
import type { BestState } from './useLaboratoryActions';
const LOCAL_STORAGE_KEY = 'empiricml_studio_v3';
export function useWorkspaceState() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const accepted = useRef<Experiment[]>([]);
  const nextRequest = useRef(0);
  const lastApplied = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++nextRequest.current;
    try {
      const projects = await api<Project[]>('/projects');
      if (request <= lastApplied.current) return;
      lastApplied.current = request;
      accepted.current = accepted.current.filter(
        (experiment) =>
          !projects.some((project) =>
            project.laboratories.some((lab) =>
              lab.experiments.some((item) => item.id === experiment.id),
            ),
          ),
      );
      setProjects((previous) =>
        mergeAccepted(preserveBest(projects, previous), accepted.current),
      );
      setLoadError('');
    } catch (error) {
      if (request <= lastApplied.current) return;
      lastApplied.current = request;
      setLoadError(String(error));
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => {
      clearInterval(timer);
      lastApplied.current = ++nextRequest.current;
    };
  }, [refresh]);

  const acceptExperiments = (experiments: Experiment[]) => {
    lastApplied.current = ++nextRequest.current;
    accepted.current = [...accepted.current, ...experiments];
    setProjects((previous) => mergeAccepted(previous, experiments));
  };
  const [currentView, setCurrentView] = useState<
    'projects' | 'project-detail' | 'lab-detail'
  >('projects');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null,
  );
  const [selectedLabId, setSelectedLabId] = useState<string | null>(null);

  // Modals
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [isCreateLabOpen, setIsCreateLabOpen] = useState(false);

  // Safe In-App Delete Confirmation State (replaces window.confirm)
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    type: 'progetto' | 'laboratorio';
    id: string;
    name: string;
  } | null>(null);

  // System Status Feedback Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback(
    (
      type: 'success' | 'error' | 'info',
      title: string,
      description?: string,
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) || null;
  const selectedLab =
    selectedProject?.laboratories.find((l) => l.id === selectedLabId) || null;

  const acceptBest = (labId: string, best: BestState) => {
    setProjects((previous) =>
      previous.map((project) => ({
        ...project,
        laboratories: project.laboratories.map((lab) =>
          applyBest(lab, labId, best),
        ),
      })),
    );
  };
  return {
    acceptBest,
    projects,
    acceptExperiments,
    refresh,
    loading,
    loadError,
    currentView,
    setCurrentView,
    setSelectedProjectId,
    setSelectedLabId,
    isCreateProjectOpen,
    setIsCreateProjectOpen,
    isCreateLabOpen,
    setIsCreateLabOpen,
    deleteConfirmation,
    setDeleteConfirmation,
    toasts,
    addToast,
    dismissToast,
    selectedProject,
    selectedLab,
  };
}

function mergeAccepted(
  projects: Project[],
  experiments: Experiment[],
): Project[] {
  return projects.map((project) => ({
    ...project,
    laboratories: project.laboratories.map((lab) => ({
      ...lab,
      experiments: [
        ...lab.experiments,
        ...experiments.filter(
          (experiment) =>
            experiment.labId === lab.id &&
            !lab.experiments.some((item) => item.id === experiment.id),
        ),
      ],
    })),
  }));
}

function applyBest(
  lab: Project['laboratories'][number],
  labId: string,
  best: BestState,
) {
  return lab.id === labId && (best.bestRevision ?? 0) >= (lab.bestRevision ?? 0)
    ? {
        ...lab,
        bestExperimentId: best.bestExperimentId,
        bestRevision: best.bestRevision,
      }
    : lab;
}

function preserveBest(projects: Project[], previous: Project[]): Project[] {
  const known = new Map(
    previous
      .flatMap((project) => project.laboratories)
      .map((lab) => [lab.id, lab]),
  );
  return projects.map((project) => ({
    ...project,
    laboratories: project.laboratories.map((lab) =>
      applyBest(lab, lab.id, known.get(lab.id) || lab),
    ),
  }));
}
