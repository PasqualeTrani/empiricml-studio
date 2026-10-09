import { useState, useEffect, useCallback, useRef } from 'react';
import { Project, Experiment } from '../types/empiric';
import { api } from '../api';
import { ToastMessage } from '../components/Toast';
const LOCAL_STORAGE_KEY = 'empiricml_studio_v3';
export function useWorkspaceState() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const nextRequest = useRef(0);
  const lastApplied = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++nextRequest.current;
    try {
      const projects = await api<Project[]>('/projects');
      if (request <= lastApplied.current) return;
      lastApplied.current = request;
      setProjects(projects);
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

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) || null;
  const selectedLab =
    selectedProject?.laboratories.find((l) => l.id === selectedLabId) || null;

  return {
    projects,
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
