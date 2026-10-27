import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
export const versions = JSON.parse(
  readFileSync(new URL('./tool-versions.json', import.meta.url), 'utf8'),
);

function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.status}).`);
  }
}

export function toolVersion(command, args, env) {
  const result = spawnSync(command, args, { env, encoding: 'utf8' });
  if (result.status !== 0) return null;
  return result.stdout.match(/\b\d+\.\d+\.\d+\b/)?.[0] ?? null;
}

// Preserve broken or temporary links instead of installing into disposable storage.
export function persistentDirectory(path) {
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (existing?.isSymbolicLink()) {
    const backup = mkdtempSync(`${path}.backup-`);
    renameSync(path, join(backup, 'link'));
    console.log(`Previous link preserved at ${backup}/link`);
  } else if (existing && !existing.isDirectory()) {
    throw new Error(`Expected a directory at ${path}.`);
  }
  mkdirSync(path, { recursive: true });
}

export function verifyChecksum(archive, checksum) {
  const expected = checksum.trim().split(/\s+/)[0];
  const actual = createHash('sha256').update(archive).digest('hex');
  if (!/^[a-f0-9]{64}$/i.test(expected) || actual !== expected.toLowerCase()) {
    throw new Error('Qlty release checksum verification failed.');
  }
}

function qltyTarget() {
  const architecture = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
  const operatingSystem = {
    linux: 'unknown-linux-gnu',
    darwin: 'apple-darwin',
  }[process.platform];
  if (!architecture || !operatingSystem) {
    throw new Error('This installer supports Linux and macOS on x64/arm64.');
  }
  return `${architecture}-${operatingSystem}`;
}

function installQlty(binary, env) {
  if (toolVersion(binary, ['--version'], env) === versions.qlty) return;
  const directory = mkdtempSync(join(tmpdir(), 'empiricml-tools-'));
  try {
    const asset = `qlty-${qltyTarget()}.tar.xz`;
    const url = `https://github.com/qltysh/qlty/releases/download/v${versions.qlty}/${asset}`;
    const archive = join(directory, asset);
    for (const suffix of ['', '.sha256']) {
      run(
        'curl',
        [
          '--fail',
          '--location',
          '--retry',
          '3',
          '--silent',
          '--show-error',
          `${url}${suffix}`,
          '--output',
          `${archive}${suffix}`,
        ],
        env,
      );
    }
    verifyChecksum(
      readFileSync(archive),
      readFileSync(`${archive}.sha256`, 'utf8'),
    );
    run('tar', ['-xJf', archive, '--strip-components=1', '-C', directory], env);
    const candidate = join(directory, 'qlty');
    if (toolVersion(candidate, ['--version'], env) !== versions.qlty) {
      throw new Error('Downloaded Qlty does not match the pinned version.');
    }
    copyFileSync(candidate, `${binary}.new`);
    chmodSync(`${binary}.new`, 0o755);
    renameSync(`${binary}.new`, binary);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function installPythonTools(env) {
  for (const [name, command, args] of [
    ['commitizen', 'cz', ['version']],
    ['pre-commit', 'pre-commit', ['--version']],
  ]) {
    const binary = join(env.PIPX_BIN_DIR, command);
    const managed = join(env.PIPX_HOME, 'venvs', name, 'bin', command);
    if (
      toolVersion(managed, args, env) !== versions[name] ||
      !existsSync(binary) ||
      realpathSync(binary) !== realpathSync(managed)
    ) {
      run('pipx', ['install', '--force', `${name}==${versions[name]}`], env);
    }
  }
}

function linkQlty(binary, destination) {
  if (existsSync(destination) && realpathSync(destination) === binary) return;
  if (lstatSync(destination, { throwIfNoEntry: false })) {
    const backup = mkdtempSync(`${destination}.backup-`);
    renameSync(destination, join(backup, 'qlty'));
    console.log(`Previous Qlty command preserved at ${backup}/qlty`);
  }
  symlinkSync(binary, destination);
}

export function installTools() {
  qltyTarget();
  const home = homedir();
  const bin = join(home, '.local', 'bin');
  const qltyHome = join(home, '.qlty');
  const env = {
    ...process.env,
    PIPX_HOME: join(home, '.local', 'share', 'pipx'),
    PIPX_BIN_DIR: bin,
    QLTY_HOME: qltyHome,
    PATH: `${bin}:${process.env.PATH}`,
  };
  mkdirSync(bin, { recursive: true });
  persistentDirectory(env.PIPX_HOME);
  persistentDirectory(qltyHome);
  mkdirSync(join(qltyHome, 'bin'), { recursive: true });
  installPythonTools(env);
  const qlty = join(qltyHome, 'bin', 'qlty');
  installQlty(qlty, env);
  linkQlty(qlty, join(bin, 'qlty'));
  run('pipx', ['ensurepath', '--prepend'], env);
  for (const [name, command, args] of [
    ['commitizen', 'cz', ['version']],
    ['pre-commit', 'pre-commit', ['--version']],
    ['qlty', 'qlty', ['--version']],
  ]) {
    const actual = toolVersion(command, args, env);
    if (actual !== versions[name])
      throw new Error(
        `${command}: expected ${versions[name]}, found ${actual}.`,
      );
    console.log(`${name} ${actual}`);
  }
  run('qlty', ['install'], env);
  run(
    'pre-commit',
    [
      'install',
      '--install-hooks',
      '--hook-type',
      'pre-commit',
      '--hook-type',
      'commit-msg',
      '--hook-type',
      'pre-push',
    ],
    env,
  );
  console.log(
    `Tools and hooks installed. For this shell: export PATH="${bin}:$PATH"`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    installTools();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
