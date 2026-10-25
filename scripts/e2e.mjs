import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

mkdirSync('.e2e-sources', { recursive: true });
const args = [
  'compose',
  '-p',
  'empiricml-e2e',
  '-f',
  'compose.yaml',
  '-f',
  'docker/compose.e2e.yaml',
];
function run(command, options) {
  const result = spawnSync(command, options, {
    stdio: 'inherit',
    env: {
      ...process.env,
      STUDIO_FRONTEND_PORT: '3001',
      STUDIO_SOURCE_DIR: './.e2e-sources',
      E2E_BASE_URL: 'http://localhost:3001',
    },
  });
  if (result.status !== 0)
    throw new Error(`${command} failed (${result.status})`);
}
try {
  const build = process.env.E2E_SKIP_BUILD === '1' ? [] : ['--build'];
  run('docker', [...args, 'up', '-d', ...build, '--wait']);
  if (process.env.E2E_LOCAL_BROWSER === '1') {
    run('npx', [
      'playwright',
      'test',
      '--config',
      'frontend/playwright.config.ts',
    ]);
  } else
    run('docker', [
      ...args,
      '--profile',
      'e2e',
      'run',
      '--no-deps',
      '--rm',
      'browser-tests',
    ]);
} finally {
  run('docker', [...args, 'down', '--volumes']);
}
