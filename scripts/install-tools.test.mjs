import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  persistentDirectory,
  toolVersion,
  verifyChecksum,
  versions,
} from './install-tools.mjs';

test('Qlty checksum validation rejects corrupt archives and invalid checksums', () => {
  const archive = Buffer.from('release archive');
  const checksum = createHash('sha256').update(archive).digest('hex');
  verifyChecksum(archive, `${checksum}  qlty.tar.xz\n`);
  verifyChecksum(archive, checksum);
  assert.throws(
    () => verifyChecksum(Buffer.from('corrupt'), checksum),
    /checksum/,
  );
  assert.throws(() => verifyChecksum(archive, ''), /checksum/);
});

test('persistent tool homes preserve dangling links and survive repeated setup', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tool-home-test-'));
  try {
    const home = join(directory, '.qlty');
    const missing = join(directory, 'missing-cache');
    symlinkSync(missing, home);
    persistentDirectory(home);
    const backup = readdirSync(directory).find((name) =>
      name.startsWith('.qlty.backup-'),
    );
    assert.equal(readlinkSync(join(directory, backup, 'link')), missing);
    assert.equal(existsSync(missing), false);
    assert.equal(lstatSync(home).isDirectory(), true);
    writeFileSync(join(home, 'installed'), 'keep');
    persistentDirectory(home);
    assert.equal(readFileSync(join(home, 'installed'), 'utf8'), 'keep');
    assert.equal(readdirSync(directory).length, 2);
    const file = join(directory, 'ordinary-file');
    writeFileSync(file, 'preserve');
    assert.throws(() => persistentDirectory(file), /Expected a directory/);
    assert.equal(readFileSync(file, 'utf8'), 'preserve');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('version checks reject unsuccessful commands even with version output', () => {
  assert.equal(
    toolVersion(
      process.execPath,
      ['-e', 'console.log("qlty 0.662.0")'],
      process.env,
    ),
    '0.662.0',
  );
  assert.equal(
    toolVersion(
      process.execPath,
      ['-e', 'console.log("qlty 0.662.0"); process.exit(1)'],
      process.env,
    ),
    null,
  );
  assert.equal(toolVersion('/nonexistent-tool', [], process.env), null);
});

test('hook and Qlty configuration versions match the installer manifest', () => {
  const hooks = readFileSync(
    new URL('../.pre-commit-config.yaml', import.meta.url),
    'utf8',
  );
  const qlty = readFileSync(
    new URL('../.qlty/qlty.toml', import.meta.url),
    'utf8',
  );
  assert.ok(
    hooks.includes(`minimum_pre_commit_version: ${versions['pre-commit']}\n`),
  );
  assert.ok(hooks.includes(`rev: v${versions.commitizen}\n`));
  assert.ok(qlty.includes(`cli_version = "${versions.qlty}"\n`));
});
