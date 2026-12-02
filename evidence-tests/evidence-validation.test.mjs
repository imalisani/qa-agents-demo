import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { aggregateEvidence } from '../scripts/evidence-validation.mjs';
import { createRun, currentRunScope } from '../scripts/evidence-run.mjs';
import { complete, hash, now, performance, playwright, required, scope, spec, testCase, unit } from './synthetic-fixtures.mjs';

const aggregate = (files, needed = required) => aggregateEvidence({ files, scope, required: needed, now, hash });
const edit = (files, name, change) => {
  const input = JSON.parse(files[name]);
  change(input);
  files[name] = JSON.stringify(input);
};
const setReport = (files, report) => { files['functional.json'] = JSON.stringify(report); };

test('complete and valid inputs pass with independently specified totals and metrics', () => {
  const pack = aggregate(complete());
  assert.equal(pack.status, 'passed');
  assert.equal(pack.schemaVersion, 2);
  assert.equal(pack.qualityGate.state, 'PASSED');
  assert.equal(pack.tests.total, 6);
  assert.equal(pack.tests.passed, 6);
  assert.equal(pack.tests.failed, 0);
  assert.equal(pack.coverage.branches, 100);
  assert.equal(pack.performance.requests, 15);
  assert.ok(required.every(suite => pack.gates[suite].state === 'PASSED'));
});

const negative = [
  ['missing required suite', 'functional', 'NOT_RUN', 'MISSING_SOURCE', f => delete f['functional.json']],
  ['empty suite', 'functional', 'INVALID_EVIDENCE', 'EMPTY_PLAYWRIGHT_SUITE', f => setReport(f, playwright('functional', [], { expected: 0 }))],
  ['empty file', 'functional', 'INVALID_EVIDENCE', 'EMPTY_OR_MISSING_FILE', f => { f['functional.json'] = ' \n'; }],
  ['invalid JSON', 'functional', 'INVALID_EVIDENCE', 'MALFORMED_JSON', f => { f['functional.json'] = '{'; }],
  ['unexpected JSON structure', 'functional', 'INVALID_EVIDENCE', 'UNEXPECTED_STRUCTURE', f => { f['functional.json'] = '[]'; }],
  ['global error without tests', 'functional', 'BLOCKED', 'GLOBAL_PLAYWRIGHT_ERRORS', f => setReport(f, playwright('functional', [], { expected: 0 }, [{}]))],
  ['global error with passed tests', 'functional', 'BLOCKED', 'GLOBAL_PLAYWRIGHT_ERRORS', f => setReport(f, playwright('functional', [spec('functional')], {}, [{}]))],
  ['all tests skipped', 'functional', 'SKIPPED', 'PLAYWRIGHT_NONPASSING_CASES', f => setReport(f, playwright('functional', [spec('functional', [testCase('skipped', ['skipped'], 'skipped')])], { expected: 0, skipped: 1 }))],
  ['unknown test status', 'functional', 'INVALID_EVIDENCE', 'UNKNOWN_TEST_STATUS', f => edit(f, 'functional.json', r => { r.suites[0].specs[0].tests[0].status = 'green'; })],
  ['failed test', 'functional', 'FAILED', 'PLAYWRIGHT_NONPASSING_CASES', f => setReport(f, playwright('functional', [spec('functional', [testCase('unexpected', ['failed'])])], { expected: 0, unexpected: 1 }))],
  ['flaky test', 'functional', 'FLAKY', 'PLAYWRIGHT_NONPASSING_CASES', f => setReport(f, playwright('functional', [spec('functional', [testCase('flaky', ['failed', 'passed'])])], { expected: 0, flaky: 1 }))],
  ['tests never run', 'functional', 'NOT_RUN', 'PLAYWRIGHT_NONPASSING_CASES', f => setReport(f, playwright('functional', [spec('functional', [testCase('skipped', [])])], { expected: 0, skipped: 1 }))],
  ['inconsistent counts', 'functional', 'INVALID_EVIDENCE', 'INCONSISTENT_PLAYWRIGHT_COUNTS', f => edit(f, 'functional.json', r => { r.stats.expected = 2; })],
  ['inconsistent attempt data', 'functional', 'INVALID_EVIDENCE', 'INCONSISTENT_TEST_OUTCOME', f => edit(f, 'functional.json', r => { r.suites[0].specs[0].tests[0].results = []; })],
  ['duplicate result', 'functional', 'INVALID_EVIDENCE', 'DUPLICATE_PLAYWRIGHT_SPEC', f => setReport(f, playwright('functional', [spec('functional'), spec('functional')], { expected: 2 }))],
  ['duplicate project test', 'functional', 'INVALID_EVIDENCE', 'DUPLICATE_OR_UNKNOWN_PROJECT_TEST', f => setReport(f, playwright('functional', [spec('functional', [testCase(), testCase()])], { expected: 2 }))],
  ['duplicate across suites', 'integration', 'INVALID_EVIDENCE', 'DUPLICATE_CROSS_SUITE_TEST', f => { f['integration.json'] = JSON.stringify(playwright('integration', [spec('functional')])); }],
  ['missing branch coverage', 'unit', 'INVALID_EVIDENCE', 'INVALID_BRANCH_COVERAGE', f => unit(f, { branches: null })],
  ['branch coverage under 90', 'unit', 'FAILED', 'BRANCH_COVERAGE_BELOW_MINIMUM', f => unit(f, { branches: 89.99, exitCode: 1 })],
  ['unit process failed despite passing assertions', 'unit', 'BLOCKED', 'UNIT_PROCESS_FAILED', f => unit(f, { exitCode: 1 })],
  ['unit stdout changed after report', 'unit', 'INVALID_EVIDENCE', 'INVALID_UNIT_RECEIPT', f => { f['unit-tests.txt'] += 'changed\n'; }],
  ['unit counts exceed total', 'unit', 'INVALID_EVIDENCE', 'INCONSISTENT_UNIT_COUNTS', f => unit(f, { counts: [1, 1, 1, 0, 0, 0] })],
  ['performance has zero requests', 'performance', 'INVALID_EVIDENCE', 'INVALID_PERFORMANCE_METRICS', f => edit(f, 'k6-summary.json', r => { r.metrics.http_reqs.values.count = 0; })],
  ['incomplete performance metrics', 'performance', 'INVALID_EVIDENCE', 'INVALID_PERFORMANCE_METRICS', f => edit(f, 'k6-summary.json', r => { delete r.metrics.http_req_duration.values['p(95)']; })],
  ['wrong threshold', 'performance', 'INVALID_EVIDENCE', 'MISSING_PERFORMANCE_THRESHOLD', f => edit(f, 'k6-summary.json', r => { r.metrics.http_req_failed.thresholds = { 'rate<0.02': { ok: true } }; })],
  ['performance threshold failed', 'performance', 'FAILED', 'PERFORMANCE_THRESHOLD_FAILED', f => edit(f, 'k6-summary.json', r => {
    r.metrics.http_req_duration.values['p(95)'] = 500;
    r.metrics.http_req_duration.thresholds['p(95)<500'].ok = false;
  })],
  ['performance flag disagrees with metric', 'performance', 'INVALID_EVIDENCE', 'INCONSISTENT_PERFORMANCE_THRESHOLD', f => edit(f, 'k6-summary.json', r => { r.metrics.checks.values = { rate: 0.96, passes: 24, fails: 1 }; })],
  ['inconsistent performance counts', 'performance', 'INVALID_EVIDENCE', 'INCONSISTENT_PERFORMANCE_COUNTS', f => edit(f, 'k6-summary.json', r => { r.metrics.http_req_failed.values.fails = 14; })],
  ['report is from another run', 'functional', 'INVALID_EVIDENCE', 'SOURCE_RUN_MISMATCH', f => edit(f, 'functional.json', r => { r.config.metadata.qaEvidence.run.token = 'another'; })],
  ['report started before run', 'functional', 'INVALID_EVIDENCE', 'STALE_SOURCE', f => edit(f, 'functional.json', r => { r.stats.startTime = '2025-12-31T23:59:00.000Z'; })],
  ['a historical or synthetic source cannot attest the current run', 'performance', 'INVALID_EVIDENCE', 'SOURCE_RUN_MISMATCH', f => edit(f, 'k6-summary.json', r => { r.qaEvidence.run.kind = 'synthetic'; })],
];

for (const [title, suite, state, reason, mutate] of negative) {
  test(title, () => {
    const files = complete();
    mutate(files);
    const pack = aggregate(files);
    assert.equal(pack.status, 'failed');
    assert.equal(pack.qualityGate.state, state);
    assert.equal(pack.qualityGate.complete, false);
    assert.deepEqual(pack.qualityGate.blockingSuites, [suite]);
    assert.equal(pack.gates[suite].state, state);
    assert.equal(pack.gates[suite].reason, reason);
    if (['SKIPPED', 'FLAKY', 'NOT_RUN'].includes(state)) assert.equal(pack.tests.passed, 5);
  });
}

test('a scoped run identifier mismatch fails all present evidence', () => {
  const files = complete();
  edit(files, 'run.json', r => { r.attempt = '2'; });
  const pack = aggregate(files);
  assert.equal(pack.status, 'failed');
  assert.deepEqual(pack.qualityGate.issues, ['RUN_SCOPE_MISMATCH']);
  assert.equal(pack.tests.passed, 0);
});

test('unknown required evidence fails even when all supported suites pass', () => {
  const pack = aggregate(complete(), [...required, 'unknown']);
  assert.equal(pack.status, 'failed');
  assert.deepEqual(pack.qualityGate.issues, ['UNKNOWN_REQUIRED_SUITE']);
});

test('the CI gate requires the smoke profile', () => {
  const files = complete();
  edit(files, 'k6-summary.json', r => { r.profile = 'load'; });
  const pack = aggregateEvidence({ files, scope, required, now, hash, expectedProfile: 'smoke' });
  assert.equal(pack.status, 'failed');
  assert.equal(pack.gates.performance.reason, 'UNEXPECTED_PERFORMANCE_PROFILE');
});

test('legitimate partial evidence is explicit', () => {
  const files = complete();
  delete files['data.json'];
  delete files['k6-summary.json'];
  const pack = aggregate(files, ['unit', 'functional', 'integration', 'security']);
  assert.equal(pack.status, 'partial');
  assert.equal(pack.qualityGate.complete, false);
  assert.equal(pack.tests.passed, 5);
  assert.equal(pack.gates.data.state, 'NOT_RUN');
  assert.equal(pack.gates.performance.state, 'NOT_RUN');
});

test('authorized optional omission retains its reason and cannot claim full coverage', () => {
  const files = complete();
  const annotations = [{ type: 'qa-evidence-skip', description: 'Device condition documented in QA-01' }];
  setReport(files, playwright('functional', [spec('functional', [testCase('skipped', ['skipped'], 'skipped', annotations)])], { expected: 0, skipped: 1 }));
  const pack = aggregate(files, required.filter(suite => suite !== 'functional'));
  assert.equal(pack.status, 'partial');
  assert.equal(pack.tests.skipped, 1);
  assert.equal(pack.tests.passed, 5);
  assert.deepEqual(pack.gates.functional.omissions, [
    { specId: 'functional-case', project: 'chromium', authorized: true, reason: 'Device condition documented in QA-01' },
  ]);
  assert.equal(aggregate(files).status, 'failed');
});

test('different projects and configured repeats count individually', () => {
  const files = complete();
  const other = { ...testCase(), projectId: 'firefox' };
  const report = playwright('functional', [spec('functional', [testCase(), testCase(), other])], { expected: 3 });
  report.config.projects = [{ id: 'chromium', repeatEach: 2 }, { id: 'firefox', repeatEach: 1 }];
  setReport(files, report);
  const pack = aggregate(files);
  assert.equal(pack.status, 'passed');
  assert.equal(pack.gates.functional.tests, 3);
});

test('performance and branch coverage exactly at accepted boundaries', () => {
  const files = complete();
  unit(files, { branches: 90 });
  files['k6-summary.json'] = JSON.stringify(performance());
  const pack = aggregate(files);
  assert.equal(pack.status, 'passed');
  assert.equal(pack.coverage.branches, 90);
});

test('CLI exit and persisted JSON reflect the gate with isolated synthetic inputs', async t => {
  await mkdir('test-results', { recursive: true });
  const directory = await mkdtemp(join(process.cwd(), 'test-results', 'synthetic-evidence-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const scripts = join(directory, 'scripts');
  const raw = join(directory, 'evidence', 'raw');
  await mkdir(scripts);
  await mkdir(raw, { recursive: true });
  for (const name of ['generate-qa-evidence.mjs', 'evidence-validation.mjs', 'evidence-run.mjs']) {
    await copyFile(new URL('../scripts/' + name, import.meta.url), join(scripts, name));
  }
  const context = createRun();
  assert.equal(context.commit, currentRunScope().commit);
  await writeFile(join(raw, 'run.json'), JSON.stringify(context));
  const report = playwright('functional');
  report.config.metadata.qaEvidence.run = context;
  report.stats.startTime = context.startedAt;
  const path = join(raw, 'functional.json');
  const entrypoint = join(scripts, 'generate-qa-evidence.mjs');
  const invoke = () => {
    const result = spawnSync(process.execPath, [entrypoint], {
      cwd: directory, encoding: 'utf8', env: { ...process.env, REQUIRED_EVIDENCE: 'functional' },
    });
    assert.ifError(result.error);
    return result;
  };
  const packPath = join(directory, 'evidence', 'qa-evidence.json');
  await writeFile(path, JSON.stringify(report));
  assert.equal(invoke().status, 0);
  assert.equal(JSON.parse(await readFile(packPath, 'utf8')).status, 'partial');
  report.suites = [];
  report.stats.expected = 0;
  await writeFile(path, JSON.stringify(report));
  const rejected = invoke();
  assert.equal(rejected.status, 1);
  const output = JSON.parse(await readFile(packPath, 'utf8'));
  assert.equal(output.status, 'failed');
  assert.equal(output.gates.functional.state, 'INVALID_EVIDENCE');
  assert.deepEqual(JSON.parse(rejected.stdout), output);
});

test('Allure preparation rejects a same-total report with failed cases', async t => {
  await mkdir('test-results', { recursive: true });
  const directory = await mkdtemp(join(process.cwd(), 'test-results', 'synthetic-allure-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const scripts = join(directory, 'scripts');
  const raw = join(directory, 'evidence', 'raw');
  const reportDir = join(directory, 'reports', 'allure-current');
  await Promise.all([
    mkdir(scripts), mkdir(raw, { recursive: true }), mkdir(join(reportDir, 'widgets'), { recursive: true }),
    mkdir(join(directory, 'reports', 'allure'), { recursive: true }),
  ]);
  for (const name of ['prepare-report.mjs', 'evidence-run.mjs']) {
    await copyFile(new URL('../scripts/' + name, import.meta.url), join(scripts, name));
  }
  const context = createRun();
  const evidence = {
    schemaVersion: 2, status: 'passed', commit: context.commit, run: context,
    runId: context.workflowRunId ?? 'local-' + context.token,
    qualityGate: { state: 'PASSED', complete: true, blockingSuites: [], issues: [] },
    tests: { total: 6, unit: 2 },
    gates: Object.fromEntries(['functional', 'integration', 'data', 'security'].map(name => [name, { skipped: 0 }])),
  };
  const summary = { total: 4, passed: 4, failed: 0, broken: 0, skipped: 0, unknown: 0 };
  await writeFile(join(raw, 'run.json'), JSON.stringify(context));
  const evidencePath = join(directory, 'evidence', 'qa-evidence.json');
  await writeFile(evidencePath, JSON.stringify(evidence));
  const widget = join(reportDir, 'widgets', 'summary.json');
  const provenance = join(reportDir, 'provenance.json');
  const invoke = () => {
    const child = spawnSync(process.execPath, [join(scripts, 'prepare-report.mjs')], { cwd: directory, encoding: 'utf8' });
    assert.ifError(child.error);
    return child;
  };

  await writeFile(widget, JSON.stringify({ statistic: { ...summary, passed: 3, failed: 1 } }));
  const rejected = invoke();
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Allure passed differs from verified evidence/);
  await assert.rejects(readFile(provenance), { code: 'ENOENT' });

  await writeFile(widget, JSON.stringify({ statistic: summary }));
  await writeFile(evidencePath, JSON.stringify({ ...evidence, run: { ...context, attempt: '999' } }));
  const wrongAttempt = invoke();
  assert.equal(wrongAttempt.status, 1);
  assert.match(wrongAttempt.stderr, /QA Evidence Pack is from a different run/);
  await assert.rejects(readFile(provenance), { code: 'ENOENT' });

  await writeFile(evidencePath, JSON.stringify(evidence));
  const accepted = invoke();
  assert.equal(accepted.status, 0, accepted.stderr);
  const prepared = JSON.parse(await readFile(provenance, 'utf8'));
  assert.equal(prepared.attempt, context.attempt);
  assert.deepEqual(prepared.tests, summary);
});
