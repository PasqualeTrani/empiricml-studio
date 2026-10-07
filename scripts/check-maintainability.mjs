import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function readFindings(output) {
  const report = JSON.parse(output);
  if (
    report.version !== '2.1.0' ||
    !Array.isArray(report.runs) ||
    !report.runs.length
  ) {
    throw new Error(
      'Invalid SARIF report: expected version 2.1.0 and scanner runs.',
    );
  }
  return report.runs.flatMap((run) => {
    if (!run.tool?.driver?.name || !Array.isArray(run.results)) {
      throw new Error('Invalid SARIF scanner run.');
    }
    if (
      run.invocations?.some(
        (invocation) => invocation.executionSuccessful === false,
      )
    ) {
      throw new Error('SARIF reports an unsuccessful scanner invocation.');
    }
    return run.results.map((result) => {
      if (!result.ruleId || typeof result.message?.text !== 'string') {
        throw new Error('Invalid SARIF finding.');
      }
      return result;
    });
  });
}

export function checkMaintainability(runScanner = spawnSync) {
  const result = runScanner('qlty', ['smells', '--all', '--sarif', '--quiet'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Qlty smells failed (${result.status}): ${result.stderr}`);
  }
  const findings = readFindings(result.stdout);
  for (const finding of findings) {
    const location = finding.locations?.[0]?.physicalLocation;
    console.error(
      `${location?.artifactLocation?.uri ?? 'unknown'}:${location?.region?.startLine ?? '?'} ${finding.ruleId}: ${finding.message.text}`,
    );
  }
  return findings.length === 0 ? 0 : 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    process.exitCode = checkMaintainability();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
