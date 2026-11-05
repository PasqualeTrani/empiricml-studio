import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const directory = mkdtempSync(join(tmpdir(), 'studio-jupyter-build-'));
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const singletonPackages = Object.keys(manifest.dependencies).filter(
  (name) => name.startsWith('@jupyterlab/') || name.startsWith('@lumino/'),
);
try {
  writeFileSync(
    join(directory, 'package.json'),
    JSON.stringify({
      dependencies: manifest.dependencies,
      jupyterlab: { singletonPackages },
    }),
  );
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/@jupyterlab/builder/lib/build-labextension.js',
      '--core-path',
      directory,
      '.',
    ],
    { stdio: 'inherit' },
  );
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
