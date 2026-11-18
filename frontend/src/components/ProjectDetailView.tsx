import { PipelineCollection } from '../pipelines/PipelineCollection';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { ProjectData } from '../etl/ProjectData';
import type { DataSubTab } from '../etl/useProjectData';
import type { Etl } from '../etl/types';
import { KnowledgePage } from '../knowledge/KnowledgePage';
import { useDashboardNavigation } from '../dashboard/useDashboardNavigation';
import type { KnowledgeResource } from '../knowledge/types';
import type { Laboratory, Project } from '../types/empiric';
import { KnowledgeSection, type KnowledgeTab } from './KnowledgeSection';
import { ProjectSidebar, type ProjectSection } from './ProjectSidebar';
import { ResourceWindow } from './ResourceWindow';
import { ResourceTable } from './ResourceTable';
import { formatTimestamp } from './formatTimestamp';
import './resourceExplorer.css';

const DashboardPage = lazy(() =>
  import('../dashboard/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
);
const EtlEditor = lazy(() =>
  import('../etl/EtlEditor').then((module) => ({ default: module.EtlEditor })),
);

interface Props {
  project: Project;
  initialSection?: ProjectSection;
  onSectionChange?: (section: ProjectSection) => void;
  onBack: () => void;
  onRefresh?: () => void | Promise<void>;
  onSelectLab: (labId: string) => void;
  onOpenNewLab: () => void;
  onDeleteLab: (labId: string) => void;
}
export function ProjectDetailView({
  project,
  initialSection = 'connections',
  onSectionChange,
  onBack,
  onSelectLab,
  onOpenNewLab,
  onDeleteLab,
  onRefresh,
}: Props) {
  const [section, setSection] = useState<ProjectSection>(initialSection);
  useEffect(() => setSection(initialSection), [initialSection]);
  const [knowledge, setKnowledge] = useState<KnowledgeResource | null>(null);
  const knowledgeTrigger = useRef<HTMLElement | null>(null);
  const [knowledgeRefresh, setKnowledgeRefresh] = useState(0);
  const { dashboard, setDashboard, openDashboard } = useDashboardNavigation();
  const [etl, setEtl] = useState<Etl | null>(null);
  const isData = ['connections', 'datasets', 'etl', 'dashboard'].includes(
    section,
  );
  const isKnowledge = [
    'files',
    'documents',
    'diagrams',
    'python-notebooks',
  ].includes(section);
  return (
    <div className="project-explorer">
      <ProjectSidebar
        section={section}
        onBack={onBack}
        onSelect={(next) => {
          setSection(next);
          onSectionChange?.(next);
        }}
      />
      <header className="project-explorer-header">
        <h1>{project.name}</h1>
        {project.description.trim() && <p>{project.description}</p>}
      </header>
      {isData && (
        <div>
          <ProjectData
            projectId={project.id}
            initialSubTab={section as DataSubTab}
            onOpen={setEtl}
            onRefresh={onRefresh}
            onOpenDashboard={openDashboard}
          />
        </div>
      )}
      {isKnowledge && (
        <div>
          <KnowledgeSection
            projectId={project.id}
            tab={section as KnowledgeTab}
            refreshKey={knowledgeRefresh}
            onOpen={(resource, trigger) => {
              knowledgeTrigger.current = trigger;
              setKnowledge(resource);
            }}
          />
        </div>
      )}
      {section === 'pipelines' && <PipelineCollection projectId={project.id} />}
      {section === 'labs' && (
        <section className="resource-collection">
          <div className="resource-collection-header">
            <h2>Laboratori</h2>
            <button className="btn-primary" onClick={onOpenNewLab}>
              <Plus size={16} />
              Nuovo laboratorio
            </button>
          </div>
          <ResourceTable
            label="Laboratori"
            items={project.laboratories}
            onOpen={(lab) => onSelectLab(lab.id)}
            actions={(lab) => [
              { label: 'Elimina', run: () => onDeleteLab(lab.id) },
            ]}
            columns={[
              { label: 'Nome', value: (lab) => lab.name },
              { label: 'Descrizione', value: (lab) => lab.description },
              { label: 'Dataset', value: (lab) => lab.datasetName },
              {
                label: 'Metodo Cross-Validation',
                value: (lab) => lab.validationMethod,
              },
              { label: 'Metrica', value: (lab) => lab.metrics.join(', ') },
              {
                label: 'Comparazione Pipelines',
                value: comparisonCriteria,
              },
              {
                label: 'Creazione (UTC)',
                value: (lab) => Date.parse(lab.createdAt),
                render: (lab) => formatTimestamp(lab.createdAt),
              },
            ]}
          />
        </section>
      )}
      {etl && (
        <ResourceWindow
          title="Editor ETL"
          onClose={() => {
            setEtl(null);
            void onRefresh?.();
          }}
        >
          <Suspense fallback={<p role="status">Caricamento editor ETL…</p>}>
            <EtlEditor
              key={etl.id}
              initial={etl}
              onAccepted={() => {
                setEtl(null);
                setSection('etl');
                onSectionChange?.('etl');
                void onRefresh?.();
              }}
            />
          </Suspense>
        </ResourceWindow>
      )}
      {dashboard && (
        <ResourceWindow
          title="Dashboard"
          onClose={() => {
            setDashboard(null);
            void onRefresh?.();
          }}
        >
          <Suspense fallback={<p role="status">Caricamento dashboard…</p>}>
            <DashboardPage
              key={dashboard.id}
              initial={dashboard}
              onOpen={setDashboard}
              onClose={() => {
                setDashboard(null);
                void onRefresh?.();
              }}
            />
          </Suspense>
        </ResourceWindow>
      )}
      {knowledge && (
        <ResourceWindow
          title="Dettaglio risorsa"
          returnFocus={knowledgeTrigger.current}
          onClose={() => {
            setKnowledge(null);
            setKnowledgeRefresh((value) => value + 1);
          }}
        >
          <KnowledgePage
            initial={knowledge}
            onClose={() => {
              setKnowledge(null);
              setKnowledgeRefresh((value) => value + 1);
            }}
          />
        </ResourceWindow>
      )}
    </div>
  );
}

function comparisonCriteria(lab: Laboratory) {
  const criteria =
    lab.comparisonMode === 'threshold'
      ? [
          lab.thresholdPercent == null
            ? lab.comparisonDetail
            : `Soglia: ${lab.thresholdPercent}%`,
        ]
      : [
          lab.comparisonDetail,
          lab.alpha == null ? '' : `Alpha: ${lab.alpha * 100}%`,
          lab.permutations == null ? '' : `Permutazioni: ${lab.permutations}`,
        ];
  if (lab.allowedWorseFolds != null)
    criteria.push(`Fold peggiori consentiti: ${lab.allowedWorseFolds}`);
  return criteria.filter(Boolean).join('; ');
}
