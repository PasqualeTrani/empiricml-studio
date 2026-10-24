import { useExperimentPages } from './hooks/useExperimentPages';
import { useTheme } from './hooks/useTheme';
import { useWorkspaceState } from './hooks/useWorkspaceState';
import { workspaceActions } from './hooks/workspaceActions';
import { Navbar } from './components/Navbar';
import { ProjectsView } from './components/ProjectsView';
import { ProjectDetailView } from './components/ProjectDetailView';
import { LaboratoryDetailView } from './components/LaboratoryDetailView';
import { CreateProjectModal } from './components/CreateProjectModal';
import { CreateLaboratoryModal } from './components/CreateLaboratoryModal';
import { ExperimentEditorPage } from './components/ExperimentEditorPage';
import { ExperimentDetailPage } from './components/ExperimentDetailPage';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { ToastContainer } from './components/Toast';

export default function App() {
  const navigation = useExperimentPages();
  const { theme, toggleTheme } = useTheme();
  const workspace = useWorkspaceState();
  const {
    projects,
    currentView,
    isCreateProjectOpen,
    setIsCreateProjectOpen,
    isCreateLabOpen,
    setIsCreateLabOpen,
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
    <div
      className={`studio-shell view-${navigation.page?.kind || currentView}`}
    >
      <svg
        className="workspace-decoration"
        viewBox="0 0 1672 941"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <path d="M-40 250 Q50 150 200 106 M1180 941 Q1300 555 1680 554" />
        <circle cx="20" cy="202" r="3" />
        <circle cx="1356" cy="678" r="5" />
      </svg>
      {/* Top Bar with Brand and Theme Toggle */}
      <Navbar
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigateHome={() => {
          if (
            window.dispatchEvent(
              new Event('studio-before-navigate', { cancelable: true }),
            )
          )
            navigation.home(handleBackToProjects);
        }}
        navigationDisabled={navigation.busy}
      />

      {/* Main Content Area */}
      <main className="studio-main">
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
          <div hidden={!!navigation.page} inert={!!navigation.page}>
            <LaboratoryDetailView
              key={selectedLab.id}
              project={selectedProject}
              laboratory={selectedLab}
              onBack={handleBackToProjectDetail}
              onOpenNewExperiment={navigation.openEditor}
              onInspectExperiment={navigation.inspect}
            />
          </div>
        )}
        {selectedLab && navigation.page?.kind === 'editor' && (
          <ExperimentEditorPage
            laboratory={selectedLab}
            initialConfiguration={navigation.page.configuration}
            onBusyChange={navigation.setBusy}
            onClose={navigation.close}
            onAddExperiment={handleAddExperiment}
          />
        )}
        {navigation.page?.kind === 'detail' && (
          <ExperimentDetailPage
            key={navigation.page.experiment.id}
            experiment={
              selectedLab?.experiments.find(
                (e) =>
                  navigation.page?.kind === 'detail' &&
                  e.id === navigation.page.experiment.id,
              ) || navigation.page.experiment
            }
            laboratory={selectedLab}
            initialAnalysis={navigation.page.focus}
            onClose={navigation.close}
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

      {/* Destructive Action Error Prevention Modal */}
      <ConfirmDeleteModal
        key={deleteConfirmation?.id || 'closed'}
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
