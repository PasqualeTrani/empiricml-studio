import { testStorage } from './test-storage.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

mkdirSync('.e2e-sources', { recursive: true });
const storage = testStorage();
const override = `${storage.root}/compose.yaml`;
const output = resolve(
  process.env.E2E_OUTPUT_DIR || '/tmp/empiricml-e2e-results',
);
mkdirSync(output, { recursive: true, mode: 0o777 });
writeFileSync(
  override,
  JSON.stringify({
    services: {
      'browser-tests': {
        environment: { E2E_OUTPUT_DIR: '/test-results' },
        volumes: [`${output}:/test-results`],
      },
    },
    volumes: {
      workspace: {
        driver_opts: {
          type: 'none',
          o: 'bind',
          device: storage.directory('workspace'),
        },
      },
      'python-environments': {
        driver_opts: {
          type: 'none',
          o: 'bind',
          device: storage.directory('environments'),
        },
      },
    },
  }),
);
const args = [
  'compose',
  '-p',
  'empiricml-e2e',
  '-f',
  'compose.yaml',
  '-f',
  'docker/compose.e2e.yaml',
  '-f',
  override,
];
function run(command, options) {
  const result = spawnSync(command, options, {
    stdio: 'inherit',
    env: {
      ...process.env,
      STUDIO_FRONTEND_PORT: '3001',
      STUDIO_NOTEBOOK_PORT: '3003',
      COMPOSE_PROJECT_NAME: 'empiricml-e2e',
      STUDIO_DOCKER_SOCKET:
        process.env.STUDIO_DOCKER_SOCKET ||
        process.env.DOCKER_HOST?.replace('unix://', '') ||
        '/var/run/docker.sock',
      STUDIO_SOURCE_DIR: './.e2e-sources',
      E2E_BASE_URL: 'http://localhost:3001',
      E2E_CLEANUP: '1',
    },
  });
  if (result.status !== 0)
    throw new Error(`${command} failed (${result.status})`);
}
try {
  const build = process.env.E2E_SKIP_BUILD === '1' ? [] : ['--build'];
  if (build.length)
    run('docker', [
      ...args,
      '--profile',
      'notebook-build',
      'build',
      'python-kernel-image',
    ]);
  if (build.length) run('docker', [...args, 'build']);
  storage.prepare((args) => run('docker', args));
  run('docker', [...args, 'up', '-d', '--wait']);
  if (process.env.E2E_LOCAL_BROWSER === '1') {
    run('npx', [
      'playwright',
      'test',
      '--config',
      'frontend/playwright.config.ts',
      ...process.argv.slice(2),
    ]);
  } else {
    run('docker', [
      ...args,
      '--profile',
      'e2e',
      'run',
      '--no-deps',
      '--rm',
      'browser-tests',
      'npx',
      'playwright',
      'test',
      '--config',
      'frontend/playwright.config.ts',
      ...process.argv.slice(2),
    ]);
  }
} finally {
  run('docker', [...args, 'down', '--volumes']);
  storage.cleanup((args) => run('docker', args));
}
