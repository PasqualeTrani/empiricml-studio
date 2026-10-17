import { useState } from 'react';
import { AnalysisFocus } from './types/empiric';
import { useTheme } from './hooks/useTheme';
import { useWorkspaceState } from './hooks/useWorkspaceState';
import { workspaceActions } from './hooks/workspaceActions';
import { Navbar } from './components/Navbar';
import { ProjectsView } from './components/ProjectsView';
import { ProjectDetailView } from './components/ProjectDetailView';
import { LaboratoryDetailView } from './components/LaboratoryDetailView';
import { CreateProjectModal } from './components/CreateProjectModal';
import { CreateLaboratoryModal } from './components/CreateLaboratoryModal';
import { CreateExperimentModal } from './components/CreateExperimentModal';
import { ModelDetailModal } from './components/ModelDetailModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { ToastContainer } from './components/Toast';

export default function App() {
  const [analysisFocus, setAnalysisFocus] = useState<AnalysisFocus>();
  const { theme, toggleTheme } = useTheme();
  const workspace = useWorkspaceState();
  const {
    projects,
    currentView,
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
    dismissToast,
    selectedProject,
    selectedLab,
  } = workspace;
  const {
    handleSelectProject,
    handleSelectLab,
    handleBackToProjects,
    handleBackToProjectDetail,
    handleCreateProject,
    promptDeleteProject,
    confirmDeleteAction,
    handleCreateLab,
    promptDeleteLab,
    handleAddExperiment,
  } = workspaceActions(workspace);
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col font-sans transition-colors duration-150">
      {/* Top Bar with Brand and Theme Toggle */}
      <Navbar
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigateHome={handleBackToProjects}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {workspace.loading && (
          <>
            <p role="status">Caricamento del workspace…</p>
            <div aria-hidden="true" className="mt-4 space-y-2">
              <div className="skeleton-line h-10 w-full" />
              <div className="skeleton-line h-24 w-full" />
              <div className="skeleton-line h-24 w-2/3" />
            </div>
          </>
        )}
        {workspace.loadError && <p role="alert">{workspace.loadError}</p>}
        {currentView === 'projects' && (
          <ProjectsView
            projects={projects}
            onSelectProject={handleSelectProject}
            onOpenNewProject={() => setIsCreateProjectOpen(true)}
            onDeleteProject={promptDeleteProject}
          />
        )}

        {currentView === 'project-detail' && selectedProject && (
          <ProjectDetailView
            project={selectedProject}
            onBack={handleBackToProjects}
            onSelectLab={handleSelectLab}
            onOpenNewLab={() => setIsCreateLabOpen(true)}
            onDeleteLab={promptDeleteLab}
            onRefresh={workspace.refresh}
          />
        )}

        {currentView === 'lab-detail' && selectedProject && selectedLab && (
          <LaboratoryDetailView
            key={selectedLab.id}
            project={selectedProject}
            laboratory={selectedLab}
            onBack={handleBackToProjectDetail}
            onOpenNewExperiment={() => setIsCreateExperimentOpen(true)}
            onAddExperiment={handleAddExperiment}
            onInspectExperiment={(exp, focus) => {
              setAnalysisFocus(focus);
              setInspectedExperiment(exp);
            }}
          />
        )}
        {selectedLab && isCreateExperimentOpen && (
          <CreateExperimentModal
            laboratory={selectedLab}
            onClose={() => setIsCreateExperimentOpen(false)}
            onAddExperiment={handleAddExperiment}
          />
        )}
      </main>

      {/* Modals with Focus-Trapping & Accessible Attributes */}
      <CreateProjectModal
        isOpen={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
        onCreateProject={handleCreateProject}
      />

      {selectedProject && (
        <CreateLaboratoryModal
          isOpen={isCreateLabOpen}
          projectId={selectedProject.id}
          projectName={selectedProject.name}
          onClose={() => setIsCreateLabOpen(false)}
          onCreateLab={handleCreateLab}
        />
      )}

      <ModelDetailModal
        experiment={
          selectedLab?.experiments.find(
            (e) => e.id === inspectedExperiment?.id,
          ) || inspectedExperiment
        }
        laboratory={selectedLab}
        initialAnalysis={analysisFocus}
        onInspect={(exp) => {
          setAnalysisFocus(undefined);
          setInspectedExperiment(exp);
        }}
        onClose={() => setInspectedExperiment(null)}
      />

      {/* Destructive Action Error Prevention Modal */}
      <ConfirmDeleteModal
        isOpen={!!deleteConfirmation}
        title={
          deleteConfirmation?.type === 'progetto'
            ? 'Elimina Progetto'
            : 'Elimina Laboratorio'
        }
        itemName={deleteConfirmation?.name || ''}
        itemType={deleteConfirmation?.type || 'progetto'}
        warningMessage={
          deleteConfirmation?.type === 'progetto'
            ? 'Tutti i laboratori, esperimenti e configurazioni di validazione associati verranno cancellati in modo permanente.'
            : 'Tutti gli esperimenti e gli esiti registrati in questo laboratorio verranno rimossi.'
        }
        onConfirm={confirmDeleteAction}
        onCancel={() => setDeleteConfirmation(null)}
      />

      {/* System Status Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
