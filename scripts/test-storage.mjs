import { mkdtempSync, mkdirSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Test environments can exceed the persistent Codespace disk budget. Bind only
// disposable, uniquely named test volumes to the host's temporary filesystem.
export function testStorage() {
  const root = mkdtempSync(join(tmpdir(), 'studio-test-volumes-'));
  chmodSync(root, 0o777);
  function directory(name) {
    const path = join(root, name);
    mkdirSync(path, { mode: 0o777 });
    chmodSync(path, 0o777);
    return path;
  }
  return {
    root,
    directory,
    prepare(runDocker) {
      // Host default ACLs must not change the permissions of files later written
      // by containers. Fresh Docker volumes do not inherit the host /tmp ACLs.
      runDocker([
        'run',
        '--rm',
        '--network',
        'none',
        '-v',
        `${root}:/test-storage`,
        'empiricml-studio-jupyter',
        'python',
        '-c',
        `import errno, os
from pathlib import Path
root = Path('/test-storage')
for path in [root, *(p for p in root.rglob('*') if p.is_dir())]:
    for attribute in ('system.posix_acl_access', 'system.posix_acl_default'):
        try:
            os.removexattr(path, attribute)
        except OSError as error:
            if error.errno not in (errno.ENODATA, errno.ENOTSUP):
                raise
`,
      ]);
    },
    cleanup(runDocker) {
      runDocker([
        'run',
        '--rm',
        '-v',
        `${root}:/test-storage`,
        'empiricml-studio-backend',
        'python',
        '-c',
        'import shutil; from pathlib import Path; [shutil.rmtree(p) if p.is_dir() else p.unlink() for p in Path("/test-storage").iterdir()]',
      ]);
      rmSync(root, { recursive: true, force: true });
    },
    volume(name) {
      return [
        '--opt',
        'type=none',
        '--opt',
        'o=bind',
        '--opt',
        `device=${directory(name)}`,
      ];
    },
  };
}
