import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CreateProjectModal } from './CreateProjectModal';
import { CreateLaboratoryModal } from './CreateLaboratoryModal';
import { CreateExperimentModal } from './CreateExperimentModal';
import { LaboratoryDetailView } from './LaboratoryDetailView';
import { INITIAL_PROJECTS } from '../data/mockData';

it('validates the project name and submits trimmed input', () => {
  const onCreate = vi.fn();
  render(
    <CreateProjectModal isOpen onClose={vi.fn()} onCreateProject={onCreate} />,
  );
  const name = screen.getByLabelText(/Nome del Progetto/);
  fireEvent.change(name, { target: { value: 'ab' } });
  fireEvent.submit(name.closest('form')!);
  expect(screen.getByRole('alert').textContent).toContain('almeno 3');
  fireEvent.change(name, { target: { value: '  Research  ' } });
  fireEvent.submit(name.closest('form')!);
  expect(onCreate).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Research', laboratories: [] }),
  );
});

it('creates a laboratory with the selected protocol and five starter experiments', () => {
  const onCreate = vi.fn();
  render(
    <CreateLaboratoryModal
      isOpen
      projectId="p"
      projectName="Research"
      onClose={vi.fn()}
      onCreateLab={onCreate}
    />,
  );
  const name = screen.getByLabelText(/Nome del Laboratorio/);
  fireEvent.change(name, { target: { value: 'Validation' } });
  fireEvent.submit(name.closest('form')!);
  expect(onCreate).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'Validation',
      validationMethod: 'StratifiedKFold',
      experiments: expect.any(Array),
    }),
  );
  expect(onCreate.mock.calls[0][0].experiments).toHaveLength(5);
});

it('validates experiment parameters and preserves the selected preprocessing preset', () => {
  const onAdd = vi.fn();
  const laboratory = INITIAL_PROJECTS[0].laboratories[0];
  render(
    <CreateExperimentModal
      isOpen
      laboratory={laboratory}
      onClose={vi.fn()}
      onAddExperiment={onAdd}
    />,
  );
  const rate = screen.getByLabelText(/Learning Rate/);
  fireEvent.change(rate, { target: { value: '2' } });
  fireEvent.submit(rate.closest('form')!);
  expect(screen.getByRole('alert').textContent).toContain('learning rate');
  expect(onAdd).not.toHaveBeenCalled();
  fireEvent.change(rate, { target: { value: '0.1' } });
  fireEvent.submit(rate.closest('form')!);
  expect(onAdd).toHaveBeenCalledWith(
    expect.objectContaining({
      labId: laboratory.id,
      preprocessing: ['RobustScaler', 'SimpleImputer', 'TargetEncoder'],
      hyperparameters: expect.objectContaining({ learning_rate: 0.1 }),
    }),
  );
});

it('filters laboratory experiments and keeps the highest score first', () => {
  const project = INITIAL_PROJECTS[0];
  const laboratory = project.laboratories[0];
  render(
    <LaboratoryDetailView
      project={project}
      laboratory={laboratory}
      onBack={vi.fn()}
      onOpenNewExperiment={vi.fn()}
      onInspectExperiment={vi.fn()}
    />,
  );
  const best = [...laboratory.experiments].sort((a, b) => b.score - a.score)[0];
  expect(screen.getAllByRole('row')[1].textContent).toContain(best.name);
  fireEvent.change(screen.getByLabelText('Filtra esperimenti'), {
    target: { value: best.name },
  });
  expect(screen.getAllByRole('row')).toHaveLength(2);
});
