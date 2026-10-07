import { Project, Laboratory, Experiment } from '../types/empiric';
import { useWorkspaceState } from './useWorkspaceState';
type Workspace = ReturnType<typeof useWorkspaceState>;
function handleSelectProject(workspace: Workspace) {
  const { setSelectedProjectId, setSelectedLabId, setCurrentView } = workspace;
  return (projectId: string) => {
    setSelectedProjectId(projectId);
    setSelectedLabId(null);
    setCurrentView('project-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
}
function handleSelectLab(workspace: Workspace) {
  const { setSelectedLabId, setCurrentView } = workspace;
  return (labId: string) => {
    setSelectedLabId(labId);
    setCurrentView('lab-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
}
function handleBackToProjects(workspace: Workspace) {
  const { setSelectedLabId, setCurrentView } = workspace;
  return () => {
    setSelectedLabId(null);
    setCurrentView('projects');
  };
}
function handleBackToProjectDetail(workspace: Workspace) {
  const { setSelectedLabId, setCurrentView } = workspace;
  return () => {
    setSelectedLabId(null);
    setCurrentView('project-detail');
  };
}
function handleCreateProject(workspace: Workspace) {
  const {
    projects,
    setProjects,
    setSelectedProjectId,
    setSelectedLabId,
    setCurrentView,
    addToast,
  } = workspace;
  return (newProject: Project) => {
    setProjects([newProject, ...projects]);
    setSelectedProjectId(newProject.id);
    setSelectedLabId(null);
    setCurrentView('project-detail');
    addToast(
      'success',
      'Progetto creato con successo',
      `Hai aperto il progetto "${newProject.name}".`,
    );
  };
}
function promptDeleteProject(workspace: Workspace) {
  const { projects, setDeleteConfirmation } = workspace;
  return (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    setDeleteConfirmation({
      type: 'progetto',
      id: projectId,
      name: target.name,
    });
  };
}
function confirmDeleteAction(workspace: Workspace) {
  const {
    setProjects,
    selectedProjectId,
    setSelectedProjectId,
    setSelectedLabId,
    setCurrentView,
    deleteConfirmation,
    setDeleteConfirmation,
    addToast,
  } = workspace;
  return () => {
    if (!deleteConfirmation) return;

    if (deleteConfirmation.type === 'progetto') {
      const removedName = deleteConfirmation.name;
      setProjects((prev) => prev.filter((p) => p.id !== deleteConfirmation.id));
      if (selectedProjectId === deleteConfirmation.id) {
        setSelectedProjectId(null);
        setSelectedLabId(null);
        setCurrentView('projects');
      }
      addToast(
        'info',
        'Progetto eliminato',
        `Il progetto "${removedName}" è stato rimosso.`,
      );
    } else {
      deleteLaboratory(workspace);
    }
    setDeleteConfirmation(null);
  };
}
function handleCreateLab(workspace: Workspace) {
  const {
    setProjects,
    selectedProjectId,
    setSelectedLabId,
    setCurrentView,
    addToast,
  } = workspace;
  return (newLab: Laboratory) => {
    if (!selectedProjectId) return;

    setProjects((prev) =>
      prev.map((proj) => {
        if (proj.id === selectedProjectId) {
          return {
            ...proj,
            laboratories: [newLab, ...proj.laboratories],
            updatedAt: new Date().toISOString().split('T')[0],
          };
        }
        return proj;
      }),
    );

    setSelectedLabId(newLab.id);
    setCurrentView('lab-detail');
    addToast(
      'success',
      'Laboratorio configurato',
      `Definiti i protocolli per "${newLab.name}".`,
    );
  };
}
function promptDeleteLab(workspace: Workspace) {
  const { setDeleteConfirmation, selectedProject } = workspace;
  return (labId: string) => {
    const lab = selectedProject?.laboratories.find((l) => l.id === labId);
    if (!lab) return;
    setDeleteConfirmation({
      type: 'laboratorio',
      id: labId,
      name: lab.name,
    });
  };
}
function handleAddExperiment(workspace: Workspace) {
  const { setProjects, selectedProjectId, selectedLabId, addToast } = workspace;
  return (newExperiment: Experiment) => {
    if (!selectedProjectId || !selectedLabId) return;

    setProjects((prev) =>
      prev.map((proj) => {
        if (proj.id === selectedProjectId) {
          return {
            ...proj,
            laboratories: proj.laboratories.map((lab) => {
              if (lab.id === selectedLabId) {
                const updatedExperiments = [newExperiment, ...lab.experiments];
                return {
                  ...lab,
                  experiments: updatedExperiments,
                  updatedAt: new Date().toISOString().split('T')[0],
                };
              }
              return lab;
            }),
          };
        }
        return proj;
      }),
    );

    addToast(
      'success',
      'Esperimento completato',
      `Score ottenuto: ${newExperiment.score.toFixed(4)}.`,
    );
  };
}
export function workspaceActions(workspace: Workspace) {
  return {
    handleSelectProject: handleSelectProject(workspace),
    handleSelectLab: handleSelectLab(workspace),
    handleBackToProjects: handleBackToProjects(workspace),
    handleBackToProjectDetail: handleBackToProjectDetail(workspace),
    handleCreateProject: handleCreateProject(workspace),
    promptDeleteProject: promptDeleteProject(workspace),
    confirmDeleteAction: confirmDeleteAction(workspace),
    handleCreateLab: handleCreateLab(workspace),
    promptDeleteLab: promptDeleteLab(workspace),
    handleAddExperiment: handleAddExperiment(workspace),
  };
}

function deleteLaboratory(workspace: Workspace) {
  const {
    setProjects,
    selectedProjectId,
    selectedLabId,
    setSelectedLabId,
    setCurrentView,
    deleteConfirmation,
    addToast,
  } = workspace;
  if (!deleteConfirmation) return;
  const removedName = deleteConfirmation.name;
  if (selectedProjectId) {
    setProjects((prev) =>
      prev.map((proj) => {
        if (proj.id === selectedProjectId) {
          return {
            ...proj,
            laboratories: proj.laboratories.filter(
              (l) => l.id !== deleteConfirmation.id,
            ),
          };
        }
        return proj;
      }),
    );
    if (selectedLabId === deleteConfirmation.id) {
      setSelectedLabId(null);
      setCurrentView('project-detail');
    }
    addToast(
      'info',
      'Laboratorio eliminato',
      `Il laboratorio "${removedName}" è stato rimosso.`,
    );
  }
}
