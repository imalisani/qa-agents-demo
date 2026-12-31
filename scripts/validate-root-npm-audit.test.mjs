import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const validator = fileURLToPath(new URL('./validate-root-npm-audit.mjs', import.meta.url));

function report(severity) {
  return {
    auditReportVersion: 2,
    vulnerabilities: severity ? { fixture: { name: 'fixture', severity, nodes: ['node_modules/fixture'] } } : {},
    metadata: {
      vulnerabilities: {
        info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: Number(Boolean(severity)),
        ...(severity && { [severity]: 1 }),
      },
      dependencies: { dev: 2, total: 3 },
    },
  };
}

function verify(t, raw) {
  const directory = mkdtempSync(join(tmpdir(), 'root-npm-audit-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const input = join(directory, 'report.json');
  if (raw !== undefined) writeFileSync(input, raw);
  const result = spawnSync(process.execPath, [validator, input], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

for (const severity of [undefined, 'moderate']) {
  test(`accepts a complete report with ${severity ?? 'no'} findings`, t => {
    assert.equal(verify(t, JSON.stringify(report(severity))).status, 0);
  });
}

for (const severity of ['high', 'critical']) {
  test(`rejects a report with a ${severity} finding`, t => {
    const result = verify(t, JSON.stringify(report(severity)));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /high or critical/);
  });
}

test('rejects absent, malformed, and registry error output', t => {
  for (const raw of [undefined, '{', JSON.stringify({ ...report(), error: { code: 'E503' } })]) {
    assert.equal(verify(t, raw).status, 1);
  }
});

test('rejects a report without development dependencies', t => {
  const input = report();
  input.metadata.dependencies.dev = 0;
  assert.equal(verify(t, JSON.stringify(input)).status, 1);
});

test('rejects a report with inconsistent severity counts', t => {
  const input = report('moderate');
  input.metadata.vulnerabilities.moderate = 0;
  assert.equal(verify(t, JSON.stringify(input)).status, 1);
});
