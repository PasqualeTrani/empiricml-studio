import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const nodeTests = [
  'src/dashboard/geometry.test.ts',
  'src/etl/guidedDataflows.test.ts',
  'src/etl/canvasInteractions.test.ts',
  'src/etl/flowPositioning.test.ts',
  'src/components/bestScores.test.ts',
  'src/components/experimentFlow.test.ts',
  'src/hooks/previewSchema.test.ts',
  'src/hooks/experimentComposition.test.ts',
];

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: nodeTests,
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: nodeTests,
          setupFiles: ['tests/setup.ts'],
        },
      },
    ],
  },
});
