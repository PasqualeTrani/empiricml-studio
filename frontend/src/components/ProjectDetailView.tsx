import {
  ArrowLeft,
  CircleCheck as CheckCircle2,
  Clock,
  FlaskConical,
  Gauge,
  Plus,
  TestTube as TestTube2,
} from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { ProjectData, type DataSubTab } from '../etl/ProjectData';
import '../etl/etl.css';
import { useDashboardNavigation } from '../dashboard/useDashboardNavigation';
import type { Etl } from '../etl/types';
import { KnowledgePage } from '../knowledge/KnowledgePage';
import type { KnowledgeResource as Resource } from '../knowledge/types';
import type { Laboratory, Project } from '../types/empiric';
import { CardDeleteButton } from './CardDeleteButton';
import { KnowledgeSection } from './KnowledgeSection';
import { cardPillars, LaboratoryPillars } from './LaboratoryPillars';
import { ProjectHeader, type ProjectSection } from './ProjectHeader';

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

function LabCard({
  lab,
  onSelect,
  onDelete,
}: {
  lab: Laboratory;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const completedExps = lab.experiments.filter(
    (e) => e.status === 'completed',
  ).length;
  const runningExps = lab.experiments.filter(
    (e) => e.status === 'running',
  ).length;

  return (
    <div
      onClick={onSelect}
      className="laboratory-card card card-hover p-5 flex flex-col justify-between gap-4 transition group animate-slide-up"
    >
      <div className="space-y-3.5 flex-1 min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0">
              <FlaskConical
                size={18}
                className="text-teal-400"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold text-slate-100 truncate group-hover:text-primary transition">
                {lab.name}
              </h3>
              {lab.description && (
                <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed mt-0.5">
                  {lab.description}
                </p>
              )}
            </div>
          </div>
          <CardDeleteButton
            onDelete={onDelete}
            className="card-delete opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-500 hover:text-error p-1.5 rounded-md hover:bg-error/10 transition shrink-0"
            aria-label={`Elimina laboratorio ${lab.name}`}
            title="Elimina laboratorio"
          />
        </div>

        <LaboratoryPillars laboratory={lab} presentation={cardPillars} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0 pt-3 border-t border-ink-700 text-xs font-mono">
        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
          <TestTube2 className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
          <span>
            {lab.experiments.length}{' '}
            {lab.experiments.length === 1 ? 'Esperimento' : 'Esperimenti'}
          </span>
        </div>
        <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
          {lab.testDatasetId && (
            <>
              <span className="text-slate-300">
                Test set: {lab.testDatasetName}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="text-success flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            {completedExps} completati
          </span>
          {runningExps > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-warning flex items-center gap-1">
                <Clock className="w-3 h-3" aria-hidden="true" />
                {runningExps} in corso
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProjectDetailView({
  project,
  initialSection = 'data',
  onSectionChange,
  onBack,
  onSelectLab,
  onOpenNewLab,
  onDeleteLab,
  onRefresh,
}: Props) {
  const [section, setSection] = useState<ProjectSection>(initialSection);
  const [mlSubTab, setMlSubTab] = useState<'labs' | 'control'>('labs');
  const [dataSubTab, setDataSubTab] = useState<DataSubTab>('connections');
  const [knowledge, setKnowledge] = useState<Resource | null>(null);
  const [knowledgeRefresh, setKnowledgeRefresh] = useState(0);
  const knowledgeFocus = useRef<HTMLElement | null>(null);
  const { dashboard, setDashboard, openDashboard } = useDashboardNavigation();
  const [etl, setEtl] = useState<Etl | null>(null);
  useLayoutEffect(() => {
    if (!knowledge) knowledgeFocus.current?.focus();
  }, [knowledge]);

  const selectSection = (next: ProjectSection) => {
    setSection(next);
    onSectionChange?.(next);
  };

  if (etl)
    return (
      <Suspense fallback={<p role="status">Caricamento editor ETL…</p>}>
        <EtlEditor
          key={etl.id}
          initial={etl}
          projectName={project.name}
          onClose={() => {
            setEtl(null);
            setDataSubTab('etl');
            void onRefresh?.();
          }}
        />
      </Suspense>
    );

  return (
    <div className={`project-view ${knowledge || dashboard ? '' : 'pb-16'}`}>
      {dashboard && (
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
      )}
      <div
        hidden={!!knowledge || !!dashboard}
        inert={!!knowledge || !!dashboard}
      >
        <ProjectHeader
          project={project}
          activeSection={section}
          onSectionChange={selectSection}
          onBack={onBack}
        />

        {section === 'data' && (
          <ProjectData
            key={dataSubTab}
            projectId={project.id}
            initialSubTab={dataSubTab}
            onOpen={(opened) => {
              setDataSubTab('etl');
              setEtl(opened);
            }}
            onRefresh={onRefresh}
            onOpenDashboard={openDashboard}
          />
        )}

        {section === 'ml' && (
          <div className="px-5 lg:px-8 py-6 max-w-7xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-ink-900 border border-ink-700 max-w-full"
                role="tablist"
                aria-label="Risorse Machine Learning"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mlSubTab === 'labs'}
                  onClick={() => setMlSubTab('labs')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-sm font-medium transition ${
                    mlSubTab === 'labs'
                      ? 'bg-ink-700 text-slate-100 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <FlaskConical size={15} />
                  <span>Laboratori</span>
                  <span
                    className={`chip ${
                      mlSubTab === 'labs'
                        ? 'bg-teal-500/20 text-teal-300'
                        : 'bg-ink-700 text-slate-500'
                    }`}
                  >
                    {project.laboratories.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mlSubTab === 'control'}
                  onClick={() => setMlSubTab('control')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-sm font-medium transition ${
                    mlSubTab === 'control'
                      ? 'bg-ink-700 text-slate-100 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Gauge size={15} />
                  <span>Pannello di Controllo</span>
                </button>
              </div>

              {mlSubTab === 'labs' && (
                <button
                  type="button"
                  onClick={onOpenNewLab}
                  className="btn-primary group"
                >
                  <Plus
                    size={16}
                    className="transition group-hover:rotate-90 duration-300"
                  />
                  <span>Nuovo laboratorio</span>
                </button>
              )}
            </div>

            {mlSubTab === 'control' ? (
              <div className="relative overflow-hidden card p-16 text-center animate-fade-in">
                <div className="absolute -top-20 -left-20 w-64 h-64 rounded-full bg-amber-500/5 blur-3xl" />
                <div className="relative">
                  <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-ink-800 border border-ink-700 mb-5 mx-auto">
                    <Gauge size={28} className="text-slate-500" />
                  </div>
                  <h2 className="text-xl font-semibold text-slate-200">
                    Pannello di Controllo
                  </h2>
                  <p className="mt-2 max-w-md mx-auto text-sm text-slate-400">
                    Monitora i modelli in produzione: metriche, drift, latency e
                    alert. Il pannello di controllo arriverà presto.
                  </p>
                  <div className="flex items-center justify-center gap-1.5 mt-6 text-xs text-slate-600">
                    <ArrowLeft size={12} />
                    <span>Torna ai laboratori per iniziare</span>
                  </div>
                </div>
              </div>
            ) : project.laboratories.length === 0 ? (
              <div className="relative overflow-hidden card p-16 text-center animate-fade-in">
                <div className="absolute -top-20 -right-20 w-64 h-64 rounded-full bg-teal-500/5 blur-3xl" />
                <div className="relative">
                  <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-ink-800 border border-ink-700 mb-5 mx-auto">
                    <FlaskConical size={28} className="text-slate-500" />
                  </div>
                  <h2 className="text-xl font-semibold text-slate-200">
                    Nessun Laboratorio in questo progetto
                  </h2>
                  <p className="mt-2 max-w-md mx-auto text-sm text-slate-400">
                    Crea un Laboratorio definendo il Dataset di partenza, il
                    Metodo di Validazione empirica, le Metriche da tracciare e
                    il Criterio di Comparazione statistica.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenNewLab}
                    className="btn-primary group mt-6"
                  >
                    <Plus
                      size={16}
                      className="transition group-hover:rotate-90 duration-300"
                    />
                    <span>+ Definisci il Primo Laboratorio</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="collection-grid laboratory-grid animate-fade-in">
                {project.laboratories.map((lab) => (
                  <LabCard
                    key={lab.id}
                    lab={lab}
                    onSelect={() => onSelectLab(lab.id)}
                    onDelete={() => onDeleteLab(lab.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {section === 'knowledge' && (
          <KnowledgeSection
            projectId={project.id}
            refreshKey={knowledgeRefresh}
            onOpen={(resource, trigger) => {
              knowledgeFocus.current = trigger;
              setKnowledge(resource);
            }}
          />
        )}
      </div>
      {knowledge && (
        <KnowledgePage
          initial={knowledge}
          onClose={() => {
            setKnowledge(null);
            setKnowledgeRefresh((value) => value + 1);
          }}
        />
      )}
    </div>
  );
}
