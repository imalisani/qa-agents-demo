import { cp, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { currentRunScope, readRun, reportRunId } from './evidence-run.mjs';

const report = new URL('../reports/allure-current/', import.meta.url);
const summary = JSON.parse(await readFile(new URL('widgets/summary.json', report), 'utf8'));
const packUrl = new URL('../evidence/qa-evidence.json', import.meta.url);
const pack = JSON.parse(await readFile(packUrl, 'utf8'));
const scope = currentRunScope();
assert.equal(pack.schemaVersion, 2, 'Refusing an unsupported QA Evidence Pack');
assert.deepEqual(pack.run, readRun(), 'QA Evidence Pack is from a different run');
assert.ok(pack.run && pack.commit === scope.commit &&
  pack.run.commit === scope.commit && pack.run.workflowRunId === scope.workflowRunId &&
  pack.run.attempt === scope.attempt && pack.run.workingTreeDirty === scope.workingTreeDirty &&
  pack.runId === reportRunId(pack.run), 'Invalid report provenance');
const verified = pack.status === 'passed' && pack.qualityGate.state === 'PASSED' && pack.qualityGate.complete === true;
const partial = pack.status === 'partial' && pack.qualityGate.state === 'NOT_RUN' && pack.qualityGate.complete === false;
assert.ok((verified || (!process.env.GITHUB_ACTIONS && partial)) &&
  !pack.qualityGate.blockingSuites.length && !pack.qualityGate.issues.length,
  'QA gate did not validate this report. Allure diagnostics remain available.');
const total = pack.tests.total - pack.tests.unit;
const skipped = ['functional', 'integration', 'security', 'data']
  .reduce((sum, suite) => sum + (pack.gates[suite].skipped ?? 0), 0);
assert.ok(total > 0, 'Refusing to prepare an empty Allure report');
const expected = { total, passed: total - skipped, failed: 0, broken: 0, skipped, unknown: 0 };
for (const [key, value] of Object.entries(expected)) {
  assert.equal(summary.statistic[key], value, `Allure ${key} differs from verified evidence`);
}
await writeFile(new URL('provenance.json', report), JSON.stringify({
  commit: pack.commit,
  runId: pack.runId,
  attempt: pack.run.attempt,
  workingTreeDirty: pack.run.workingTreeDirty,
  generatedAt: new Date().toISOString(),
  tests: summary.statistic,
}, null, 2));
await cp(packUrl, new URL('qa-evidence.json', report));

// Keep the old, curated showcase explicitly separate from current CI results.
await cp(new URL('../reports/allure/', import.meta.url), new URL('archive/', report), { recursive: true });
