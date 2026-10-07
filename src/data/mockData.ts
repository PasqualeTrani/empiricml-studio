import { Project } from '../types/empiric';
import projects from './projects.json';

// Seed records are static data, validated by the JSON hooks and exercised by UI tests.
export const INITIAL_PROJECTS = projects as Project[];
