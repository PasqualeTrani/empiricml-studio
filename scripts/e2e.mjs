import { spawnSync } from 'node:child_process';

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
    env: { ...process.env, STUDIO_FRONTEND_PORT: '3001' },
  });
  if (result.status !== 0)
    throw new Error(`${command} failed (${result.status})`);
}
try {
  run('docker', [...args, 'up', '-d', '--build', '--wait']);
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
