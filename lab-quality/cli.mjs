import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runGate } from './gate.mjs';
import { readPlatform, safeDirectory } from './inputs.mjs';
import policy from './policy.v1.json' with { type: 'json' };

function outputDirectory(input) {
  const directory = resolve(fileURLToPath(new URL('../test-results', import.meta.url)));
  const outputBase = resolve(directory, 'lab-quality');
  const overlaps = (a, b) => {
    const rel = relative(a, b);
    return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`);
  };
  if (overlaps(input, outputBase) || overlaps(outputBase, input)) throw new Error('OVERLAPPING_OUTPUT');
  for (const path of [directory, outputBase]) {
    try {
      mkdirSync(path);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    safeDirectory(path);
  }
  return mkdtempSync(resolve(outputBase, 'audit-'));
}

function main() {
  const { values } = parseArgs({ options: Object.fromEntries(
    ['input', 'commit', 'run-id', 'attempt', 'foundation-status', 'at'].map(key => [key, { type: 'string' }]),
  ) });
  const { input, commit, 'run-id': runId, attempt, 'foundation-status': foundationStatus } = values;
  if (!input || !commit || !/^[a-f0-9]{40}$/.test(commit) || !runId || !/^[1-9][0-9]{0,19}$/.test(runId) ||
      !attempt || !/^[1-9][0-9]{0,5}$/.test(attempt) || !['success', 'failure', 'cancelled', 'skipped'].includes(foundationStatus)) {
    throw new Error('EXPLICIT_SCOPE_REQUIRED');
  }
  const auditedAt = new Date(values.at ?? Date.now()).toISOString();
  const inputPath = resolve(input);
  const output = outputDirectory(inputPath);
  const scope = { commit, runId, attempt: Number(attempt), foundationStatus };
  const platforms = Object.fromEntries(policy.platforms.map(platform => [platform, readPlatform(inputPath, scope, platform)]));
  const { auditReport, auditText, goldenReport } = runGate(scope, platforms, auditedAt);
  writeFileSync(resolve(output, 'audit-report.json'), auditText, { flag: 'wx' });
  writeFileSync(resolve(output, 'golden-report.json'), JSON.stringify(goldenReport, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ verdict: goldenReport.verdict, auditId: auditReport.auditId,
    ...auditReport.metrics, ...goldenReport.metrics }));
  return goldenReport.verdict === 'NO-GO' ? 1 : 0;
}

try {
  process.exitCode = main();
} catch {
  console.error('Lab QA could not complete. Verify the explicit scope and the readable input and output directories.');
  process.exitCode = 1;
}
