import { createContext, useContext } from 'react';
import type { Connection, Definition, Shape } from './types';
export const DiagramContext = createContext<{
  notebookId?: string;
  editChart?: (shape: Shape) => void;
  definition: Definition;
  interactive: boolean;
  shape: (id: string, update: Partial<Shape>) => void;
  connection: (id: string, update: Partial<Connection>) => void;
  begin: () => void;
  end: () => void;
} | null>(null);
export function useDiagram() {
  const context = useContext(DiagramContext);
  if (!context) throw new Error('Missing diagram context');
  return context;
}
