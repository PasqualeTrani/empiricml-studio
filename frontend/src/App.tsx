import { navigateStudio } from './knowledge/navigation';
import { useState } from 'react';
import { useExperimentPages } from './hooks/useExperimentPages';
import { useTheme } from './hooks/useTheme';
import { useWorkspaceState } from './hooks/useWorkspaceState';
import { workspaceActions } from './hooks/workspaceActions';
import { Navbar } from './components/Navbar';
import { ProjectsView } from './components/ProjectsView';
import { ProjectDetailView } from './components/ProjectDetailView';
import type { ProjectSection } from './components/ProjectHeader';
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
  const [projectSection, setProjectSection] = useState<ProjectSection>('data');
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
      <Navbar
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigateHome={() => {
          void navigateStudio(() => {
            setProjectSection('data');
            navigation.home(handleBackToProjects);
          });
        }}
        navigationDisabled={navigation.busy}
      />

      <main className="studio-main">
        {workspace.loading && (
          <div className="max-w-7xl mx-auto px-5 lg:px-8 py-6">
            <p role="status">Caricamento del workspace…</p>
            <div aria-hidden="true" className="mt-4 space-y-2">
              <div className="skeleton-line h-10 w-full" />
              <div className="skeleton-line h-24 w-full" />
              <div className="skeleton-line h-24 w-2/3" />
            </div>
          </div>
        )}
        {workspace.loadError && (
          <div className="max-w-7xl mx-auto px-5 lg:px-8 py-4">
            <p role="alert">{workspace.loadError}</p>
          </div>
        )}
        {currentView === 'projects' && (
          <ProjectsView
            projects={projects}
            onSelectProject={(id) => {
              setProjectSection('data');
              handleSelectProject(id);
            }}
            onOpenNewProject={() => setIsCreateProjectOpen(true)}
            onDeleteProject={promptDeleteProject}
          />
        )}

        {currentView === 'project-detail' && selectedProject && (
          <ProjectDetailView
            key={`${selectedProject.id}-${projectSection}`}
            project={selectedProject}
            initialSection={projectSection}
            onSectionChange={setProjectSection}
            onBack={() => {
              setProjectSection('data');
              handleBackToProjects();
            }}
            onSelectLab={(labId) => {
              setProjectSection('ml');
              handleSelectLab(labId);
            }}
            onOpenNewLab={() => setIsCreateLabOpen(true)}
            onDeleteLab={promptDeleteLab}
            onRefresh={workspace.refresh}
          />
        )}

        {currentView === 'lab-detail' && selectedProject && selectedLab && (
          <div hidden={!!navigation.page} inert={!!navigation.page}>
            <LaboratoryDetailView
              onBestChanged={workspace.acceptBest}
              key={selectedLab.id}
              project={selectedProject}
              laboratory={selectedLab}
              onBack={() => {
                setProjectSection('ml');
                handleBackToProjectDetail();
              }}
              onRefresh={workspace.refresh}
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

      <CreateProjectModal
        isOpen={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
        onCreateProject={async (project) => {
          setProjectSection('data');
          await handleCreateProject(project);
        }}
      />

      {selectedProject && (
        <CreateLaboratoryModal
          isOpen={isCreateLabOpen}
          projectId={selectedProject.id}
          projectName={selectedProject.name}
          onClose={() => setIsCreateLabOpen(false)}
          onCreateLab={async (lab) => {
            setProjectSection('ml');
            await handleCreateLab(lab);
          }}
        />
      )}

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
            ? 'Tutti i documenti, schemi, laboratori, esperimenti e configurazioni di validazione associati verranno cancellati in modo permanente.'
            : 'Tutti gli esperimenti e gli esiti registrati in questo laboratorio verranno rimossi.'
        }
        onConfirm={confirmDeleteAction}
        onCancel={() => setDeleteConfirmation(null)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
