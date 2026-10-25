import { FileText, Workflow, BookText, Plus } from 'lucide-react';
import { useState } from 'react';

type KnowledgeSubTab = 'docs' | 'schema' | 'notebook';

const subTabs: {
  id: KnowledgeSubTab;
  label: string;
  icon: typeof FileText;
  description: string;
  actionLabel: string;
  glowClass: string;
}[] = [
  {
    id: 'docs',
    label: 'Docs',
    icon: FileText,
    description:
      'Scrivi e organizza file di documentazione in formato .md per descrivere ipotesi, metodologie e risultati. La sezione Docs arriverà presto.',
    actionLabel: 'Nuovo documento',
    glowClass: '-top-20 -right-20 bg-teal-500/5',
  },
  {
    id: 'schema',
    label: 'Schema',
    icon: Workflow,
    description:
      'Progetta diagrammi architetturali, flussi logici e mappe concettuali costruiti tramite canva. La sezione Schema arriverà presto.',
    actionLabel: 'Nuovo schema',
    glowClass: '-top-20 -left-20 bg-amber-500/5',
  },
  {
    id: 'notebook',
    label: 'Notebook',
    icon: BookText,
    description:
      'Esplora i dati, costruisci visualizzazioni interattive e approfondisci le analisi nei tuoi notebook. I notebook arriveranno presto.',
    actionLabel: 'Nuovo notebook',
    glowClass: '-top-20 -right-20 bg-teal-500/5',
  },
];

export function KnowledgeSection() {
  const [subTab, setSubTab] = useState<KnowledgeSubTab>('docs');
  const current = subTabs.find((item) => item.id === subTab) || subTabs[0];
  const CurrentIcon = current.icon;

  return (
    <div className="px-5 lg:px-8 py-6 max-w-7xl mx-auto">
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-ink-900 border border-ink-700 mb-6 max-w-full">
        {subTabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-sm font-medium transition cursor-pointer ${
                subTab === item.id
                  ? 'bg-ink-700 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon size={15} />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="relative overflow-hidden card p-8 sm:p-16 text-center animate-fade-in">
        <div
          className={`absolute w-64 h-64 rounded-full blur-3xl ${current.glowClass}`}
        />
        <div className="relative">
          <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-ink-800 border border-ink-700 mb-5 mx-auto">
            <CurrentIcon size={28} className="text-slate-500" />
          </div>
          <h2 className="text-xl font-semibold text-slate-200">
            {current.label}
          </h2>
          <p className="mt-2 max-w-md mx-auto text-sm text-slate-400">
            {current.description}
          </p>
          <button
            type="button"
            disabled
            className="btn-primary group mt-6 opacity-50 cursor-not-allowed"
          >
            <Plus
              size={16}
              className="transition group-hover:rotate-90 duration-300"
            />
            {current.actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
