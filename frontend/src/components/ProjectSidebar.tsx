import pipelines from '../assets/navigation/pipelines.svg';
import atom from '../assets/navigation/atom.svg';
import connections from '../assets/navigation/connections.svg';
import dataset from '../assets/navigation/dataset.svg';
import etl from '../assets/navigation/etl.svg';
import dashboard from '../assets/navigation/dashboard.svg';
import files from '../assets/navigation/files.svg';
import docs from '../assets/navigation/docs.svg';
import schema from '../assets/navigation/schema.svg';
import notebook from '../assets/navigation/notebook.svg';
import laboratories from '../assets/navigation/laboratories.svg';

export const projectSections = [
  { id: 'connections', label: 'Connessioni', icon: connections },
  { id: 'datasets', label: 'Dataset', icon: dataset },
  { id: 'etl', label: 'ETL', icon: etl },
  { id: 'dashboard', label: 'Dashboard', icon: dashboard },
  { id: 'files', label: 'Files', icon: files },
  { id: 'documents', label: 'Docs', icon: docs },
  { id: 'diagrams', label: 'Schema', icon: schema },
  { id: 'python-notebooks', label: 'Notebook', icon: notebook },
  { id: 'labs', label: 'Laboratori', icon: laboratories },
  { id: 'pipelines', label: 'Pipeline', icon: pipelines },
] as const;
export type ProjectSection = (typeof projectSections)[number]['id'];
export function ProjectSidebar({
  section,
  onSelect,
  onBack,
}: {
  section: ProjectSection;
  onSelect: (section: ProjectSection) => void;
  onBack: () => void;
}) {
  return (
    <nav className="project-sidebar" aria-label="Risorse del progetto">
      <button
        className="project-home"
        title="Tutti i progetti"
        aria-label="Tutti i progetti"
        onClick={onBack}
      >
        <img src={atom} alt="" />
      </button>
      {projectSections.map((item) => (
        <button
          key={item.id}
          title={item.label}
          aria-label={item.label}
          aria-current={section === item.id ? 'page' : undefined}
          onClick={() => onSelect(item.id)}
        >
          <img src={item.icon} alt="" />
          <span className="sidebar-tooltip" aria-hidden="true">
            {item.label}
          </span>
        </button>
      ))}
    </nav>
  );
}
