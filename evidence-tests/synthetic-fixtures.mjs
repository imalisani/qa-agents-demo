// Synthetic inputs for validator regression only. Never written to the real evidence directory.
import { createHash } from 'node:crypto';

export const scope = { commit: 'a'.repeat(40), workflowRunId: '123', attempt: '1', workingTreeDirty: false };
export const run = {
  ...scope, kind: 'actual', token: '11111111-2222-4333-8444-555555555555', startedAt: '2026-01-01T00:00:00.000Z',
};
export const now = '2026-01-01T00:01:00.000Z';
export const required = ['unit', 'functional', 'integration', 'security', 'data', 'performance'];
export const hash = text => createHash('sha256').update(text).digest('hex');

export function testCase(status = 'expected', attempts = ['passed'], expectedStatus = 'passed', annotations = []) {
  return {
    status, projectId: 'chromium', expectedStatus, annotations,
    results: attempts.map((state, retry) => ({ status: state, retry })),
  };
}

export function spec(name, tests = [testCase()]) {
  return { id: name + '-case', title: name, file: name + '.spec.ts', line: 1, column: 1, tests };
}

export function playwright(name, specs = [spec(name)], stats = {}, errors = []) {
  return {
    config: { metadata: { qaEvidence: { run, suite: name } }, projects: [{ id: 'chromium', repeatEach: 1 }] },
    suites: [{ specs }], errors,
    stats: { startTime: '2026-01-01T00:00:01.000Z', expected: 1, unexpected: 0, flaky: 0, skipped: 0, ...stats },
  };
}

export function unit(files, { branches = 100, exitCode = 0, counts = [2, 2, 0, 0, 0, 0] } = {}) {
  const stdout = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']
    .map((key, index) => 'ℹ ' + key + ' ' + counts[index]);
  if (branches !== null) stdout.push('ℹ all files | 100.00 | ' + branches + ' | 100.00 |');
  files['unit-tests.txt'] = stdout.join('\n') + '\n';
  files['unit-tests.json'] = JSON.stringify({
    qaEvidence: { run, suite: 'unit' }, stdoutSha256: hash(files['unit-tests.txt']), exitCode,
  });
}

export function performance() {
  return {
    qaEvidence: { run, suite: 'performance' }, profile: 'smoke', generatedAt: '2026-01-01T00:00:30.000Z',
    metrics: {
      http_req_duration: { values: { 'p(95)': 2.5 }, thresholds: { 'p(95)<500': { ok: true } } },
      http_req_failed: { values: { rate: 0, passes: 0, fails: 15 }, thresholds: { 'rate<0.01': { ok: true } } },
      checks: { values: { rate: 1, passes: 25, fails: 0 }, thresholds: { 'rate>0.99': { ok: true } } },
      http_reqs: { values: { count: 15, rate: 100 } },
    },
  };
}

export function complete() {
  const files = {
    'run.json': JSON.stringify(run), 'k6-summary.json': JSON.stringify(performance()),
  };
  for (const name of ['functional', 'integration', 'security', 'data']) files[name + '.json'] = JSON.stringify(playwright(name));
  unit(files);
  return files;
}
