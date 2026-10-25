import { FormError } from './FormError';
import { useModalFocus } from '../hooks/useModalFocus';
import { useState, useEffect, useRef } from 'react';
import { Project } from '../types/empiric';
import { X } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreateProject: (newProject: Project) => void;
}

export function CreateProjectModal({
  isOpen,
  onClose,
  onCreateProject,
}: Props) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setDescription('');
      setErrorMessage('');
    }
  }, [isOpen]);
  useModalFocus(isOpen, onClose, inputRef);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage('Il nome del progetto è obbligatorio');
      return;
    }
    if (trimmedName.length < 3) {
      setErrorMessage(
        'Il nome del progetto deve contenere almeno 3 caratteri.',
      );
      return;
    }

    const newProject: Project = {
      id: `proj-${Date.now()}`,
      name: trimmedName,
      description: description.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      laboratories: [],
    };

    onCreateProject(newProject);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg card animate-scale-in">
        <div className="flex items-start justify-between p-5 border-b border-ink-700">
          <div>
            <h2
              id="create-project-title"
              className="text-lg font-semibold text-slate-100"
            >
              Nuovo progetto
            </h2>
            <p className="mt-0.5 text-sm text-slate-400">
              Crea un nuovo workspace per i tuoi esperimenti
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost -mr-2 p-2 rounded-lg"
            aria-label="Chiudi finestra modale"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="p-5 max-h-[60vh] overflow-y-auto space-y-4">
            <FormError
              message={errorMessage}
              className="p-3 rounded-lg bg-error/10 border border-error/20 text-tertiary flex items-start gap-2 text-xs"
            />
            <div>
              <label
                htmlFor="project-name"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                Nome del Progetto
              </label>
              <input
                ref={inputRef}
                id="project-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="es. Customer Churn Analysis"
                className="input"
                autoComplete="off"
              />
            </div>
            <div>
              <label
                htmlFor="project-desc"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                Descrizione
              </label>
              <textarea
                id="project-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Breve descrizione degli obiettivi del progetto..."
                rows={4}
                className="input resize-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 p-5 border-t border-ink-700 bg-ink-900/50 rounded-b-xl">
            <button type="button" onClick={onClose} className="btn-secondary">
              Annulla
            </button>
            <button type="submit" className="btn-primary">
              Crea progetto
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
