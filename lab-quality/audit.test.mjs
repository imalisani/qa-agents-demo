import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { audit, deriveVerdict } from './audit.mjs';
import { readPlatform, decode } from './inputs.mjs';
import { inspectReport } from './report.mjs';
import dataset from './golden.v1.json' with { type: 'json' };
import policy from './policy.v1.json' with { type: 'json' };

import { checkCatalog } from './contract.mjs';
import { validDataset } from './golden.mjs';
import { runGate } from './gate.mjs';
import { sha256 } from './receipts.mjs';
import corpus from '../foundation/contracts/conformance.v1.json' with { type: 'json' };

const scope = { commit: '1'.repeat(40), runId: '1', attempt: 1, foundationStatus: 'success' };
const at = '2026-12-08T00:00:00.000Z';
const missing = () => Object.fromEntries(policy.platforms.map(os => [
  os, { source: `lab-foundation-${os}-1-1`, files: new Map(), error: 'ENOENT' },
]));

test('missing evidence is deterministic, blocked and leaves inputs intact', () => {
  const input = missing();
  const before = structuredClone(input);
  const result = audit(scope, input, at);
  assert.equal(result.verdict, 'NO-GO');
  assert.equal(result.metrics.evidence.valid, 0);
  assert.equal(result.metrics.evidence.expected, 22);
  assert.ok(result.metrics.blocked > 0);
  assert.equal(result.metrics.planned, result.metrics.executed + result.metrics.blocked);
  assert.equal(inspectReport(result), null);
  assert.equal(inspectReport({ ...result, verdict: 'GO' }), 'AUDIT_VERDICT');
  assert.deepEqual(result, audit(scope, input, at));
  assert.deepEqual(input, before);
});

test('no empty approval, optional failures limited, mandatory blockage always NO-GO', () => {
  const controls = ['contract', 'policy', 'reliability', 'evidence'].map(component => ({
    component, required: true, status: 'PASSED',
  }));
  assert.equal(deriveVerdict([], []), 'NO-GO');
  assert.equal(deriveVerdict(controls, []), 'GO');
  assert.equal(deriveVerdict(controls, ['documented residual']), 'GO WITH LIMITATIONS');
  assert.equal(deriveVerdict([...controls, { component: 'evidence', required: false, status: 'FAILED' }], []),
    'GO WITH LIMITATIONS');
  assert.equal(deriveVerdict([...controls, { component: 'evidence', required: true, status: 'BLOCKED' }], []), 'NO-GO');
});

test('golden definitions have unique versioned case and mutation references', () => {
  assert.equal(validDataset(dataset), true);
  assert.equal(validDataset({ ...dataset, cases: [] }), false);
  assert.equal(validDataset({ ...dataset, cases: dataset.cases.slice(1) }), false);
  assert.equal(new Set(dataset.cases.map(item => item.id)).size, dataset.cases.length);
  assert.equal(new Set(dataset.cases.map(item => item.input)).size, dataset.cases.length);
  for (const item of dataset.cases) assert.equal(item.datasetVersion, dataset.version);
});

test('reader checks local provenance path, caps file size and rejects junctions and malformed wire data', t => {
  const root = mkdtempSync(join(tmpdir(), 'lab-quality-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const platform = policy.platforms[0];
  const bundle = join(root, `lab-foundation-${platform}-1-1`);
  const isolated = join(root, 'fixture');
  mkdirSync(isolated);
  mkdirSync(bundle);
  const group = join(bundle, 'conformance-aaaaaa');
  symlinkSync(isolated, group, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(readPlatform(root, scope, platform).error, 'EVIDENCE_UNREADABLE');
  assert.equal(readPlatform(root, { ...scope, attempt: 2 }, platform).error, 'ENOENT');
  const group2 = join(bundle, 'conformance-aaaaa1');
  mkdirSync(group2);
  writeFileSync(join(group2, 'conformance-report.json'), Buffer.alloc(policy.limits.fileBytes + 1));
  assert.equal(readPlatform(root, scope, platform).files.size, 0);
  assert.throws(() => decode(Buffer.from('{"field":1,"field":2}')));
  assert.throws(() => decode(Buffer.from([0xff])));
});

test('independent expectations reject drift with unchanged case counts and coverage', () => {
  const declaration = structuredClone(corpus);
  const row = declaration.cases.find(item => item.id === 'grant-expiry');
  row.expected = { stage: 'accepted', code: 'OK' };
  const actual = [];
  checkCatalog((...args) => actual.push(args), declaration);
  assert.deepEqual(actual[0].slice(0, 3), ['contract', 'CATALOG', false]);
});

test('a schema-invalid receipt leaves structured diagnostics and a bound NO-GO decision', () => {
  const input = missing();
  const platform = input[policy.platforms[0]];
  delete platform.error;
  const path = 'denials-aaaaaa/00000000-0000-0000-0000-000000000001.receipt.json';
  platform.files.set(path, Buffer.from(JSON.stringify({ recordedAt: [] })));
  const before = audit(scope, missing(), at);
  const { auditReport, auditText, goldenReport } = runGate(scope, input, at);
  assert.equal(goldenReport.verdict, 'NO-GO');
  assert.equal(auditReport.verdict, goldenReport.verdict);
  assert.notEqual(auditReport.auditId, before.auditId);
  assert.equal(goldenReport.auditReportSha256, sha256(auditText));
  assert.equal(goldenReport.metrics.mutationsExecuted, 0);
  assert.ok(auditReport.findings.some(item => item.code === 'RECEIPT_SCHEMA'));
});
