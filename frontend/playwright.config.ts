import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 240000,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3001',
    headless: true,
    extraHTTPHeaders: process.env.E2E_GITHUB_TOKEN
      ? { 'X-Github-Token': process.env.E2E_GITHUB_TOKEN }
      : {},
  },
  outputDir: process.env.E2E_OUTPUT_DIR || 'test-results',
  reporter: 'list',
});
