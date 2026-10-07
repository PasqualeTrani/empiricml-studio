import { DescriptionField } from './DescriptionField';
import { NameField } from './NameField';
import { FormError } from './FormError';
import { useModalFocus } from '../hooks/useModalFocus';
import { useState, useEffect, useRef } from 'react';
import { Project } from '../types/empiric';
import { X, Sparkles } from 'lucide-react';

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
  }, [isOpen, onClose]);
  useModalFocus(isOpen, onClose, inputRef);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage(
        'Il nome del progetto è obbligatorio. Inserisci un titolo descrittivo.',
      );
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
      description:
        description.trim() ||
        'Progetto di ricerca empirica creato con EmpiricML Studio.',
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString().split('T')[0],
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-strong)] rounded-2xl p-6 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)]">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="create-project-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Nuovo Progetto
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Imposta i dettagli del contenitore per i tuoi benchmark
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            aria-label="Chiudi finestra modale"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Callout if validation fails */}
        <FormError
          message={errorMessage}
          className="mt-4 p-3 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-fg)]/20 text-[var(--status-danger-fg)] flex items-start gap-2 text-xs"
        />

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <NameField
            id="project-name"
            label="Nome del Progetto"
            required
            inputRef={inputRef}
            placeholder="es. Valutazione Rischio Creditizio Retail"
            value={name}
            onChange={(value) => {
              setName(value);
              if (errorMessage) setErrorMessage('');
            }}
          />

          <DescriptionField
            label="Descrizione"
            id="project-desc"
            rows={3}
            placeholder="Descrivi l’ambito applicativo o gli obiettivi del progetto..."
            value={description}
            onChange={setDescription}
            className="w-full px-3.5 py-2.5 text-xs bg-[var(--bg-input)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] rounded-lg text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors leading-relaxed resize-y"
          />

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-95 rounded-lg transition-all shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Crea Progetto
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
