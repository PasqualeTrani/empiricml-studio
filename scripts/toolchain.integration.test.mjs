import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { readFindings } from './check-maintainability.mjs';

const root = resolve(import.meta.dirname, '..');

function run(cwd, executable, args) {
  const result = spawnSync(executable, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}

function succeed(cwd, executable, args) {
  const result = run(cwd, executable, args);
  assert.equal(
    result.status,
    0,
    `${executable} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`,
  );
  return result.stdout;
}

function repository() {
  const directory = mkdtempSync(join(tmpdir(), 'empiricml-toolchain-'));
  succeed(directory, 'git', ['init', '-b', 'main']);
  succeed(directory, 'git', ['config', 'user.name', 'Toolchain Test']);
  succeed(directory, 'git', [
    'config',
    'user.email',
    'toolchain@example.invalid',
  ]);
  return directory;
}

function copy(directory, file) {
  cpSync(join(root, file), join(directory, file), { recursive: true });
}

for (const [message, expected] of [
  ['fix: correct a regression', '0.0.2'],
  ['feat: add a capability', '0.1.0'],
  ['feat!: change the public contract', '1.0.0'],
]) {
  test(`release ${message} produces ${expected} with synchronized files and an annotated tag`, () => {
    const directory = repository();
    try {
      for (const file of ['.cz.toml', 'package.json', 'package-lock.json'])
        copy(directory, file);
      for (const file of ['package.json', 'package-lock.json']) {
        const path = join(directory, file);
        const data = JSON.parse(readFileSync(path, 'utf8'));
        data.version = '0.0.1';
        if (data.packages) data.packages[''].version = '0.0.1';
        writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
      }
      succeed(directory, 'git', ['add', '.']);
      succeed(directory, 'git', ['commit', '-m', 'chore: initialize fixture']);
      succeed(directory, 'git', [
        'tag',
        '-a',
        'v0.0.1',
        '-m',
        'Initial fixture version',
      ]);
      succeed(directory, 'git', ['commit', '--allow-empty', '-m', message]);
      succeed(directory, 'cz', ['bump', '--dry-run']);
      assert.equal(
        JSON.parse(readFileSync(join(directory, 'package.json'))).version,
        '0.0.1',
      );
      succeed(directory, 'cz', ['bump', '--yes']);
      const manifest = JSON.parse(
        readFileSync(join(directory, 'package.json')),
      );
      const lock = JSON.parse(
        readFileSync(join(directory, 'package-lock.json')),
      );
      assert.equal(manifest.version, expected);
      assert.equal(lock.version, expected);
      assert.equal(lock.packages[''].version, expected);
      assert.equal(
        succeed(directory, 'git', ['cat-file', '-t', `v${expected}`]).trim(),
        'tag',
      );
      assert.match(
        readFileSync(join(directory, 'CHANGELOG.md'), 'utf8'),
        new RegExp(expected.replaceAll('.', '\\.')),
      );
      assert.equal(
        succeed(directory, 'git', ['log', '-1', '--format=%s']).trim(),
        `chore(release): 0.0.1 -> ${expected}`,
      );
      if (expected === '0.0.2') {
        succeed(directory, 'git', [
          'commit',
          '--allow-empty',
          '-m',
          'fix: another regression',
        ]);
        succeed(directory, 'cz', ['bump', '--yes']);
        const changelog = readFileSync(join(directory, 'CHANGELOG.md'), 'utf8');
        assert.match(changelog, /0\.0\.2/);
        assert.match(changelog, /0\.0\.3/);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}

test('real hooks validate commit messages and stop for formatting rewrites', () => {
  const directory = repository();
  try {
    copy(directory, '.pre-commit-config.yaml');
    copy(directory, '.cz.toml');
    writeFileSync(
      join(directory, 'valid.txt'),
      'feat: add laboratory comparison\n',
    );
    writeFileSync(
      join(directory, 'invalid.txt'),
      'a message without a commit type\n',
    );
    succeed(directory, 'pre-commit', [
      'run',
      'commitizen',
      '--hook-stage',
      'commit-msg',
      '--commit-msg-filename',
      'valid.txt',
    ]);
    assert.notEqual(
      run(directory, 'pre-commit', [
        'run',
        'commitizen',
        '--hook-stage',
        'commit-msg',
        '--commit-msg-filename',
        'invalid.txt',
      ]).status,
      0,
    );
    writeFileSync(join(directory, 'sample.json'), '{"z":1,"a":2}\n');
    succeed(directory, 'git', ['add', '.']);
    const first = run(directory, 'pre-commit', [
      'run',
      'pretty-format-json',
      '--files',
      'sample.json',
    ]);
    assert.notEqual(first.status, 0);
    assert.equal(
      readFileSync(join(directory, 'sample.json'), 'utf8'),
      '{\n  "z": 1,\n  "a": 2\n}\n',
    );
    succeed(directory, 'pre-commit', [
      'run',
      'pretty-format-json',
      '--files',
      'sample.json',
    ]);
    succeed(directory, 'pre-commit', ['run', 'no-commit-to-branch']);
    succeed(directory, 'git', ['switch', '-c', 'master']);
    assert.notEqual(
      run(directory, 'pre-commit', ['run', 'no-commit-to-branch']).status,
      0,
    );
    assert.equal(
      succeed(directory, 'git', ['log', '--all', '--oneline']).trim(),
      '',
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Python lint, high severity security, and complexity fixtures activate the configured tools', () => {
  const directory = repository();
  try {
    mkdirSync(join(directory, '.qlty'));
    copy(directory, '.qlty/qlty.toml');
    copy(directory, 'ruff.toml');
    writeFileSync(
      join(directory, 'backend.py'),
      'import subprocess\nimport unused_module\n\ndef execute(command):\n    subprocess.Popen(command, shell=True)\n',
    );
    succeed(directory, 'git', ['add', '.']);
    const lint = run(directory, 'qlty', [
      'check',
      '--all',
      '--no-fix',
      '--no-formatters',
      '--no-progress',
      '--filter',
      'ruff,bandit',
      '--sarif',
    ]);
    assert.notEqual(lint.status, 0);
    assert.match(lint.stdout, /ruff/);
    assert.match(lint.stdout, /bandit/);
    writeFileSync(
      join(directory, 'backend.py'),
      'import subprocess\n\ndef execute(command):\n    subprocess.run([command], check=True)\n',
    );
    succeed(directory, 'qlty', [
      'check',
      '--all',
      '--no-formatters',
      '--no-progress',
      '--filter',
      'bandit',
      '--no-cache',
    ]);
    writeFileSync(join(directory, 'backend.py'), 'message = "hello"\n');
    succeed(directory, 'qlty', [
      'fmt',
      '--filter',
      'ruff',
      '--no-progress',
      'backend.py',
    ]);
    assert.equal(
      readFileSync(join(directory, 'backend.py'), 'utf8'),
      "message = 'hello'\n",
    );
    writeFileSync(
      join(directory, 'backend.py'),
      'def complex_function(value):\n' +
        Array.from(
          { length: 16 },
          (_, index) =>
            `    if value == ${index}:\n        value += ${index + 1}\n`,
        ).join('') +
        '    return value\n',
    );
    const findings = readFindings(
      succeed(directory, 'qlty', ['smells', '--all', '--quiet', '--sarif']),
    );
    assert.ok(
      findings.some((finding) => finding.ruleId === 'qlty:function-complexity'),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('full maintainability detects duplication between separate files', () => {
  const directory = repository();
  try {
    mkdirSync(join(directory, '.qlty'));
    copy(directory, '.qlty/qlty.toml');
    const body = Array.from(
      { length: 18 },
      (_, index) => `  const value${index} = input + ${index};`,
    ).join('\n');
    for (const file of ['first.js', 'second.js']) {
      writeFileSync(
        join(directory, file),
        `export function compute(input) {\n${body}\n  return value17;\n}\n`,
      );
    }
    succeed(directory, 'git', ['add', '.']);
    const findings = readFindings(
      succeed(directory, 'qlty', ['smells', '--all', '--quiet', '--sarif']),
    );
    assert.ok(
      findings.some((finding) =>
        /identical-code|similar-code/.test(finding.ruleId),
      ),
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.locations?.[0]?.physicalLocation?.artifactLocation?.uri ===
          'first.js',
      ),
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.locations?.[0]?.physicalLocation?.artifactLocation?.uri ===
          'second.js',
      ),
    );
    copy(directory, 'scripts');
    assert.equal(
      run(directory, 'node', ['scripts/check-maintainability.mjs']).status,
      1,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Trivy blocks High/Critical vulnerabilities in development dependencies', () => {
  const directory = repository();
  try {
    mkdirSync(join(directory, '.qlty'));
    copy(directory, '.qlty/qlty.toml');
    copy(directory, 'trivy.yaml');
    copy(directory, '.trivyignore.yaml');
    writeFileSync(
      join(directory, 'package.json'),
      JSON.stringify({
        name: 'vulnerable-fixture',
        version: '0.0.1',
        devDependencies: { lodash: '4.17.20' },
      }),
    );
    writeFileSync(
      join(directory, 'package-lock.json'),
      JSON.stringify({
        name: 'vulnerable-fixture',
        version: '0.0.1',
        lockfileVersion: 3,
        packages: {
          '': {
            name: 'vulnerable-fixture',
            version: '0.0.1',
            devDependencies: { lodash: '4.17.20' },
          },
          'node_modules/lodash': {
            version: '4.17.20',
            resolved: 'https://registry.npmjs.org/lodash/-/lodash-4.17.20.tgz',
            dev: true,
          },
        },
      }),
    );
    succeed(directory, 'git', ['add', '.']);
    const result = run(directory, 'qlty', [
      'check',
      '--all',
      '--filter',
      'trivy',
      '--no-cache',
      '--no-progress',
      '--sarif',
    ]);
    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.ok(
      report.runs
        .flatMap((item) => item.results)
        .some((finding) => /lodash/.test(finding.message.text)),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

function picomatchFixture(directory, version, lockDirectory) {
  const manifest = {
    name: 'picomatch-fixture',
    version: '0.0.1',
    devDependencies: { picomatch: version },
  };
  mkdirSync(join(directory, lockDirectory), { recursive: true });
  writeFileSync(
    join(directory, lockDirectory, 'package.json'),
    JSON.stringify(manifest),
  );
  writeFileSync(
    join(directory, lockDirectory, 'package-lock.json'),
    JSON.stringify({
      ...manifest,
      lockfileVersion: 3,
      packages: {
        '': manifest,
        'node_modules/picomatch': { version, dev: true },
      },
    }),
  );
}

for (const [scenario, version, lockDirectory, expired, status] of [
  ['reviewed package', '4.0.7', '.', false, 0],
  ['another version', '4.0.6', '.', false, 1],
  ['another lockfile', '4.0.7', 'nested', false, 1],
  ['expired exception', '4.0.7', '.', true, 1],
]) {
  test(`Trivy scopes the picomatch exception: ${scenario}`, () => {
    const directory = repository();
    try {
      mkdirSync(join(directory, '.qlty'));
      for (const file of ['.qlty/qlty.toml', 'trivy.yaml', '.trivyignore.yaml'])
        copy(directory, file);
      if (expired) {
        const path = join(directory, '.trivyignore.yaml');
        writeFileSync(
          path,
          readFileSync(path, 'utf8').replace(
            /expired_at: \d{4}-\d{2}-\d{2}/,
            'expired_at: 2000-01-01',
          ),
        );
      }
      picomatchFixture(directory, version, lockDirectory);
      succeed(directory, 'git', ['add', '.']);
      const result = run(directory, 'qlty', [
        'check',
        '--all',
        '--filter',
        'trivy',
        '--no-cache',
        '--no-progress',
        '--sarif',
      ]);
      assert.equal(result.status, status, result.stdout + result.stderr);
      const findings = readFindings(result.stdout);
      assert.equal(
        findings.some((finding) => finding.ruleId.includes('CVE-2026-112366')),
        status === 1,
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}
