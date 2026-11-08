import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const instance = `studio-jupyter-test-${randomUUID().slice(0, 8)}`;
const environment = { ...process.env };
if (environment.NOTEBOOK_TEST_DOCKER_HOST)
  environment.DOCKER_HOST = environment.NOTEBOOK_TEST_DOCKER_HOST;
const socket = (
  environment.DOCKER_HOST || 'unix:///var/run/docker.sock'
).replace('unix://', '');
if (!socket.startsWith('/'))
  throw new Error('Notebook tests require a local Unix Docker socket');
function docker(args) {
  const result = spawnSync('docker', args, {
    stdio: 'inherit',
    env: environment,
  });
  if (result.status !== 0)
    throw new Error(`Docker test operation failed (${result.status})`);
}
const server = createServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
await new Promise((resolve) => server.close(resolve));
const volumes = ['data', 'environments', 'runtime'].map(
  (kind) => `${instance}-${kind}`,
);
let managerStopped = false;
try {
  // Bind only this invocation's temporary volumes when durable Docker storage is full.
  if (environment.NOTEBOOK_TEST_VOLUME_ROOT) {
    for (const volume of volumes) {
      const directory = resolve(environment.NOTEBOOK_TEST_VOLUME_ROOT, volume);
      mkdirSync(directory, { recursive: true, mode: 0o755 });
      docker([
        'volume',
        'create',
        '--driver',
        'local',
        '--opt',
        'type=none',
        '--opt',
        'o=bind',
        '--opt',
        `device=${directory}`,
        volume,
      ]);
    }
  }
  const builds =
    environment.NOTEBOOK_TEST_SKIP_BUILD === '1'
      ? []
      : [
          ['python-kernel', 'python-kernel'],
          ['jupyter', 'jupyter'],
        ];
  for (const [file, image] of builds) {
    docker([
      'build',
      '--network',
      'host',
      '-f',
      `docker/${file}.Dockerfile`,
      '-t',
      `empiricml-studio-${image}`,
      '.',
    ]);
  }
  docker([
    'run',
    '-d',
    '--name',
    instance,
    '--network',
    'host',
    '-e',
    `STUDIO_GATEWAY_PORT=${port}`,
    '-e',
    `STUDIO_NOTEBOOK_INSTANCE=${instance}`,
    '-e',
    `STUDIO_MANAGER_CONTAINER=${instance}`,
    '-v',
    `${volumes[0]}:/data`,
    '-v',
    `${volumes[1]}:/environments`,
    '-v',
    `${volumes[2]}:/runtime`,
    '-v',
    `${socket}:/var/run/docker.sock`,
    'empiricml-studio-jupyter',
    'python',
    '-c',
    'from studio.db import Base, engine; Base.metadata.create_all(engine); from studio_jupyter.gateway import main; main()',
  ]);
  docker(['exec', instance, 'python', '/opt/studio/seed_test_workspace.py']);
  docker(['exec', instance, 'python', '/opt/studio/tests/gateway_test.py']);
  docker(['exec', instance, 'python', '/opt/studio/tests/etl_manager_test.py']);
  docker(['exec', instance, 'python', '/opt/studio/tests/runtime_test.py']);
  docker([
    'exec',
    instance,
    'python',
    '/opt/studio/tests/environments_test.py',
  ]);
  docker([
    'run',
    '--rm',
    '-e',
    'DATA_DIR=/data',
    '-e',
    'STUDIO_ETL_CONTAINER_TESTS=1',
    '-v',
    `${volumes[0]}:/data`,
    'empiricml-studio-backend',
    'pytest',
    '-q',
    'tests/etl_container_test.py',
  ]);
  docker([
    'exec',
    instance,
    'python',
    '-c',
    "import sys; sys.path.insert(0, '/opt/studio/tests'); from runtime_test import RuntimeTests; RuntimeTests.setUpClass(); test = RuntimeTests(); test.setUp(); test.ws.close()",
  ]);
  docker(['stop', '--time', '30', instance]);
  managerStopped = true;
  const running = spawnSync(
    'docker',
    ['ps', '-q', '--filter', `label=com.empiricml.notebooks=${instance}`],
    { encoding: 'utf8', env: environment },
  );
  if (running.status !== 0 || running.stdout.trim())
    throw new Error('Manager shutdown left notebook containers running');
} finally {
  if (!managerStopped)
    spawnSync(
      'docker',
      ['exec', instance, 'sh', '-c', 'tail -n 35 /runtime/*/server.log'],
      {
        stdio: 'inherit',
        env: environment,
      },
    );
  spawnSync('docker', ['logs', '--tail', '40', instance], {
    stdio: 'inherit',
    env: environment,
  });
  spawnSync('docker', ['rm', '-f', instance], {
    stdio: 'inherit',
    env: environment,
  });
  // Remove only containers and volumes labelled/named by this unique test invocation.
  const containers = spawnSync(
    'docker',
    ['ps', '-aq', '--filter', `label=com.empiricml.notebooks=${instance}`],
    { encoding: 'utf8', env: environment },
  );
  for (const id of containers.stdout.trim().split('\n').filter(Boolean))
    spawnSync('docker', ['rm', '-f', id], { env: environment });
  if (environment.NOTEBOOK_TEST_VOLUME_ROOT)
    for (const volume of volumes)
      spawnSync(
        'docker',
        [
          'run',
          '--rm',
          '-v',
          `${volume}:/test-data`,
          'empiricml-studio-backend',
          'python',
          '-c',
          "import shutil; from pathlib import Path; [shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink() for p in Path('/test-data').iterdir()]",
        ],
        { stdio: 'inherit', env: environment },
      );
  spawnSync('docker', ['volume', 'rm', ...volumes], {
    stdio: 'inherit',
    env: environment,
  });
}
