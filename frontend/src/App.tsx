import { PipelineEditor } from './pipelines/PipelineEditor';
import type { PipelineSource } from './pipelines/types';
import { resourceOperations } from './hooks/resourceOperations';
import { navigateStudio } from './knowledge/navigation';
import { useEffect, useState } from 'react';
import { useExperimentPages } from './hooks/useExperimentPages';
import { useTheme } from './hooks/useTheme';
import { useWorkspaceState } from './hooks/useWorkspaceState';
import { workspaceActions } from './hooks/workspaceActions';
import { ResourceWindow } from './components/ResourceWindow';
import { Navbar } from './components/Navbar';
import { ProjectsView } from './components/ProjectsView';
import { ProjectDetailView } from './components/ProjectDetailView';
import type { ProjectSection } from './components/ProjectSidebar';
import { LaboratoryDetailView } from './components/LaboratoryDetailView';
import { CreateProjectModal } from './components/CreateProjectModal';
import { CreateLaboratoryModal } from './components/CreateLaboratoryModal';
import { ExperimentEditorPage } from './components/ExperimentEditorPage';
import { ExperimentDetailPage } from './components/ExperimentDetailPage';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { ToastContainer } from './components/Toast';

export default function App() {
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => {
      if (resourceOperations.browserBusy) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, []);
  const [trainingSource, setTrainingSource] = useState<PipelineSource | null>(
    null,
  );
  const navigation = useExperimentPages();
  const hideLaboratory = !!navigation.page || !!trainingSource;
  const { theme, toggleTheme } = useTheme();
  const workspace = useWorkspaceState();
  const [projectSection, setProjectSection] =
    useState<ProjectSection>('connections');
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
      {currentView === 'projects' && (
        <Navbar
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigateHome={() => {
            void navigateStudio(() => {
              setProjectSection('connections');
              navigation.home(handleBackToProjects);
            });
          }}
          navigationDisabled={navigation.busy}
        />
      )}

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
              setProjectSection('connections');
              handleSelectProject(id);
            }}
            onOpenNewProject={() => setIsCreateProjectOpen(true)}
            onDeleteProject={promptDeleteProject}
          />
        )}

        {currentView !== 'projects' && selectedProject && (
          <ProjectDetailView
            key={selectedProject.id}
            project={selectedProject}
            initialSection={projectSection}
            onSectionChange={setProjectSection}
            onBack={() => {
              setProjectSection('connections');
              handleBackToProjects();
            }}
            onSelectLab={(labId) => {
              setProjectSection('labs');
              handleSelectLab(labId);
            }}
            onOpenNewLab={() => setIsCreateLabOpen(true)}
            onDeleteLab={promptDeleteLab}
            onRefresh={workspace.refresh}
          />
        )}

        {currentView === 'lab-detail' && selectedProject && selectedLab && (
          <ResourceWindow
            title={selectedLab.name}
            busy={navigation.busy}
            onEscape={
              trainingSource
                ? () => setTrainingSource(null)
                : navigation.page
                  ? navigation.close
                  : undefined
            }
            onClose={() => {
              setTrainingSource(null);
              navigation.home(handleBackToProjectDetail);
            }}
          >
            <div hidden={hideLaboratory} inert={hideLaboratory}>
              <LaboratoryDetailView
                onTraining={(experiment) =>
                  setTrainingSource({ experiment, laboratory: selectedLab })
                }
                onBestChanged={workspace.acceptBest}
                key={selectedLab.id}
                project={selectedProject}
                laboratory={selectedLab}
                onBack={() => {
                  setProjectSection('labs');
                  handleBackToProjectDetail();
                }}
                onRefresh={workspace.refresh}
                onOpenNewExperiment={navigation.openEditor}
                onInspectExperiment={navigation.inspect}
              />
            </div>
            {trainingSource && (
              <PipelineEditor
                projectId={selectedProject.id}
                source={trainingSource}
                onBusyChange={navigation.setBusy}
                onClose={() => setTrainingSource(null)}
                onLaunched={() => {
                  setTrainingSource(null);
                  setProjectSection('pipelines');
                  navigation.home(handleBackToProjectDetail);
                }}
              />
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
          </ResourceWindow>
        )}
      </main>

      <CreateProjectModal
        isOpen={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
        onCreateProject={async (project) => {
          setProjectSection('connections');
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
            setProjectSection('labs');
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
