import assert from 'node:assert/strict';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setupAntigravity } from './setup-antigravity.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'antigravity-setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repository = join(root, 'repo with spaces');
  const userHome = join(root, 'user');
  const target = join(repository, '.agents', 'antigravity-cli');
  const profile = join(userHome, '.gemini', 'antigravity-cli');
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, 'settings.json'), '{"agentMode":"auto"}');
  return { repository, userHome, target, profile };
}

test('fresh clone uses repository settings and repeated setup preserves runtime data', (t) => {
  const f = fixture(t);
  setupAntigravity(f.repository, f.userHome);
  assert.equal(realpathSync(f.profile), realpathSync(f.target));
  writeFileSync(join(f.profile, 'runtime-fixture'), 'local-only');
  assert.equal(setupAntigravity(f.repository, f.userHome).backup, null);
  assert.equal(
    readFileSync(join(f.target, 'runtime-fixture'), 'utf8'),
    'local-only',
  );
});

test('existing profile is preserved separately without importing its credentials', (t) => {
  const f = fixture(t);
  mkdirSync(f.profile, { recursive: true });
  writeFileSync(join(f.profile, 'credential-fixture'), 'fake-token');
  const { backup } = setupAntigravity(f.repository, f.userHome);
  assert.equal(
    readFileSync(join(backup, 'credential-fixture'), 'utf8'),
    'fake-token',
  );
  assert.equal(existsSync(join(f.target, 'credential-fixture')), false);
});

test('invalid settings do not move an existing profile', (t) => {
  const f = fixture(t);
  mkdirSync(f.profile, { recursive: true });
  writeFileSync(join(f.target, 'settings.json'), '[]');
  assert.throws(
    () => setupAntigravity(f.repository, f.userHome),
    /JSON object/,
  );
  assert.equal(lstatSync(f.profile).isDirectory(), true);
  assert.equal(lstatSync(f.profile).isSymbolicLink(), false);
});

test('a link to another repository is left untouched', (t) => {
  const f = fixture(t);
  const other = join(f.userHome, 'other');
  mkdirSync(other, { recursive: true });
  mkdirSync(join(f.userHome, '.gemini'), { recursive: true });
  symlinkSync(
    other,
    f.profile,
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  assert.throws(
    () => setupAntigravity(f.repository, f.userHome),
    /different profile/,
  );
  assert.equal(realpathSync(f.profile), realpathSync(other));
});
