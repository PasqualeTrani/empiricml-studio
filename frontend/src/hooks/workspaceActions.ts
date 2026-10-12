import { api, post } from '../api';
import { Project, Laboratory } from '../types/empiric';
import { useWorkspaceState } from './useWorkspaceState';
type Workspace = ReturnType<typeof useWorkspaceState>;

export function workspaceActions(workspace: Workspace) {
  const navigate = navigator(workspace);
  const report = (error: unknown) =>
    workspace.addToast('error', 'Richiesta non riuscita', String(error));
  return {
    handleSelectProject: (id: string) => navigate('project-detail', id),
    handleSelectLab: (id: string) => navigate('lab-detail', undefined, id),
    handleBackToProjects: () => navigate('projects'),
    handleBackToProjectDetail: () => navigate('project-detail'),
    handleCreateProject: async (project: Project) => {
      try {
        const saved = await post<Project>('/projects', {
          name: project.name,
          description: project.description,
        });
        await workspace.refresh();
        navigate('project-detail', saved.id);
      } catch (error) {
        report(error);
      }
    },
    handleCreateLab: async (lab: Laboratory) => {
      await workspace.refresh();
      navigate('lab-detail', undefined, lab.id);
    },
    handleAddExperiment: async () => {
      await workspace.refresh();
    },
    promptDeleteProject: (id: string) => {
      const project = workspace.projects.find((p) => p.id === id);
      if (project)
        workspace.setDeleteConfirmation({
          type: 'progetto',
          id,
          name: project.name,
        });
    },
    promptDeleteLab: (id: string) => {
      const lab = workspace.selectedProject?.laboratories.find(
        (l) => l.id === id,
      );
      if (lab)
        workspace.setDeleteConfirmation({
          type: 'laboratorio',
          id,
          name: lab.name,
        });
    },
    confirmDeleteAction: async () => {
      const confirmation = workspace.deleteConfirmation;
      if (!confirmation) return;
      try {
        await api(`/records/${confirmation.id}`, { method: 'DELETE' });
        await workspace.refresh();
        navigate(
          confirmation.type === 'progetto' ? 'projects' : 'project-detail',
        );
        workspace.setDeleteConfirmation(null);
      } catch (error) {
        report(error);
      }
    },
  };
}

function navigator(workspace: Workspace) {
  return (
    view: 'projects' | 'project-detail' | 'lab-detail',
    projectId?: string,
    labId?: string,
  ) => {
    if (projectId) workspace.setSelectedProjectId(projectId);
    workspace.setSelectedLabId(labId || null);
    workspace.setCurrentView(view);
    workspace.setIsCreateExperimentOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
}
