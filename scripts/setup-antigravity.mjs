import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  symlinkSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Link the directory: Antigravity atomically replaces settings.json on save.
export function setupAntigravity(repository, userHome) {
  const target = realpathSync(join(repository, '.agents', 'antigravity-cli'));
  const settings = JSON.parse(
    readFileSync(join(target, 'settings.json'), 'utf8'),
  );
  if (!settings || Array.isArray(settings) || typeof settings !== 'object') {
    throw new Error('The repository settings must be a JSON object.');
  }
  const parent = join(userHome, '.gemini');
  const profile = join(parent, 'antigravity-cli');
  const existing = lstatSync(profile, { throwIfNoEntry: false });
  if (existing?.isSymbolicLink()) {
    if (realpathSync(profile) === target)
      return { profile, target, backup: null };
    throw new Error(
      `A different profile is already linked at ${profile}. ` +
        "Keep it intact and choose which repository should own this user's profile.",
    );
  }
  if (existing && !existing.isDirectory()) {
    throw new Error(`Expected a directory at ${profile}; nothing was changed.`);
  }
  mkdirSync(parent, { recursive: true });
  let backup = null;
  if (existing) {
    const backupDirectory = mkdtempSync(join(parent, 'antigravity-backup-'));
    backup = join(backupDirectory, 'profile');
    renameSync(profile, backup);
  }
  try {
    symlinkSync(
      target,
      profile,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
  } catch (error) {
    if (backup) {
      renameSync(backup, profile);
      rmdirSync(dirname(backup));
    }
    throw error;
  }
  return { profile, target, backup };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const repository = fileURLToPath(new URL('../', import.meta.url));
    const result = setupAntigravity(repository, homedir());
    console.log(
      `Active profile: ${result.profile}\nRepository profile: ${result.target}`,
    );
    if (result.backup)
      console.log(`Previous profile preserved at: ${result.backup}`);
    console.log(
      'Run agy from the repository. Sign in and approve folder trust if prompted.',
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
