import { useState, useEffect, useCallback } from 'react';
import { Project, Experiment } from '../types/empiric';
import { INITIAL_PROJECTS } from '../data/mockData';
import { ToastMessage } from '../components/Toast';
const LOCAL_STORAGE_KEY = 'empiricml_studio_v3';
export function useWorkspaceState() {
  // Projects state
  const [projects, setProjects] = useState<Project[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return INITIAL_PROJECTS;
  });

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
  const [isCreateExperimentOpen, setIsCreateExperimentOpen] = useState(false);
  const [inspectedExperiment, setInspectedExperiment] =
    useState<Experiment | null>(null);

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

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // ignore
    }
  }, [projects]);

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) || null;
  const selectedLab =
    selectedProject?.laboratories.find((l) => l.id === selectedLabId) || null;

  return {
    projects,
    setProjects,
    currentView,
    setCurrentView,
    selectedProjectId,
    setSelectedProjectId,
    selectedLabId,
    setSelectedLabId,
    isCreateProjectOpen,
    setIsCreateProjectOpen,
    isCreateLabOpen,
    setIsCreateLabOpen,
    isCreateExperimentOpen,
    setIsCreateExperimentOpen,
    inspectedExperiment,
    setInspectedExperiment,
    deleteConfirmation,
    setDeleteConfirmation,
    toasts,
    addToast,
    dismissToast,
    selectedProject,
    selectedLab,
  };
}
