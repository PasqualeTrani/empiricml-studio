import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkMaintainability,
  readFindings,
} from './check-maintainability.mjs';

const report = (results) =>
  JSON.stringify({
    version: '2.1.0',
    runs: [{ tool: { driver: { name: 'qlty' } }, results }],
  });
const scanner = (stdout) => () => ({ status: 0, stdout });

test('empty valid report passes and requests all files for cross-file duplication', () => {
  assert.equal(
    checkMaintainability((command, args) => {
      assert.equal(command, 'qlty');
      assert.deepEqual(args, ['smells', '--all', '--sarif', '--quiet']);
      return { status: 0, stdout: report([]) };
    }),
    0,
  );
});

test('findings block the commit', () => {
  assert.equal(
    checkMaintainability(
      scanner(
        report([
          { ruleId: 'similar-code', message: { text: 'Duplicate code' } },
        ]),
      ),
    ),
    1,
  );
});

test('invalid JSON and incomplete SARIF fail closed', () => {
  for (const invalid of [
    'not json',
    '{}',
    '{"version":"2.1.0","runs":[]}',
    '{"version":"2.1.0","runs":[{}]}',
    report([{}]),
  ]) {
    assert.throws(() => readFindings(invalid));
  }
});

test('scanner failures and missing executables fail closed', () => {
  assert.throws(
    () =>
      checkMaintainability(() => ({ status: 2, stderr: 'scanner failure' })),
    /scanner failure/,
  );
  assert.throws(
    () => checkMaintainability(() => ({ error: new Error('ENOENT') })),
    /ENOENT/,
  );
  const failed = JSON.parse(report([]));
  failed.runs[0].invocations = [{ executionSuccessful: false }];
  assert.throws(() => readFindings(JSON.stringify(failed)), /unsuccessful/);
});
