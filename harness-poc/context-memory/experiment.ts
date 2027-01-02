import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LocalEvidence } from '../../foundation/typescript/evidence.ts';
import { canonical, type JsonObject } from '../../foundation/typescript/json.ts';
import { checkoutProvenance, randomIds } from '../../foundation/typescript/receipts.ts';
import type { Artifact } from '../../foundation/typescript/ports.ts';
import { Memory, policy, marker } from './memory.ts';
import { publicFolder, repo, rootFor } from './paths.ts';

assert.deepEqual(process.argv.slice(2), ['--approve-local']);
assert.equal(process.cwd(), repo);
const provenance = checkoutProvenance();
if (process.env.GITHUB_ACTIONS === 'true') {
  assert.equal(provenance.commit, process.env.GITHUB_SHA);
  assert.equal(provenance.workingTreeDirty, false);
}
const unique = () => randomUUID().replaceAll('-', '');
const scope = {
  commitSha: provenance.commit, workingTreeDirty: provenance.workingTreeDirty,
  runId: process.env.GITHUB_RUN_ID ?? unique(), attempt: Number(process.env.GITHUB_RUN_ATTEMPT ?? '1'),
  environmentRef: 'context-memory-' + process.platform, invocationId: unique(),
};
const startedAt = new Date().toISOString();
const worker = fileURLToPath(new URL('./worker.ts', import.meta.url));
type Visit = { role: string; fields: string[]; bytes: number; mock: string };
type Worker = { run: string; pid: number; runtime: string; provider: string; status: string;
  visits: Visit[]; episodes?: string[]; working?: string; evidence?: string; knowledge?: string; history?: number };
const calls: Worker[] = [];
function invoke(run: string, action: string, extra: string[] = []): Worker {
  const result = spawnSync(process.execPath, ['--no-warnings', worker, run, provenance.commit, action, ...extra], {
    cwd: repo, timeout: 25000, maxBuffer: 65536, encoding: 'utf8',
  });
  if (result.error || result.status !== 0) {
    console.error('Context worker failed', action, (result.stderr ?? '').split(/\r?\n/).slice(0, 5).join('\n'));
    throw new Error('WORKER_EXECUTION');
  }
  assert.ok(!result.stdout.includes(marker));
  const row = JSON.parse(result.stdout) as Worker;
  assert.equal(row.run, run);
  assert.equal(row.runtime, 'LangGraph.js');
  assert.equal(row.provider, 'SIMULATED');
  calls.push(row);
  return row;
}
const outcomes: { id: string; status: string }[] = [];
const record = (id: string, status: string) => outcomes.push({ id, status });
async function observe(id: string, action: () => string | Promise<string>) {
  try { record(id, await action()); }
  catch (error) {
    const status = (error as Error).message;
    assert.match(status, /^[A-Z_]{3,32}$/);
    record(id, status);
  }
}
const main = unique(), denied = unique(), expired = unique();
const start = invoke(main, 'start');
record('workflow_wait', start.status);
const resume = invoke(main, 'resume');
record('workflow_resume', resume.status);
assert.notEqual(start.pid, resume.pid);
record('workflow_replay', invoke(main, 'resume').status);
invoke(denied, 'start');
record('workflow_reject', invoke(denied, 'reject').status);
invoke(expired, 'start');
record('workflow_late', invoke(expired, 'late').status);
record('workflow_clock_rollback', invoke(expired, 'resume').status);
const roles = [...start.visits, ...resume.visits];
for (const id of ['requirements','risk','design']) {
  record('roles_' + id, roles.some(role => role.role === id) ? 'PROJECTED' : 'MISSING');
}
let clock = 1050;
const init = { objective: 'Synthetic refund', storyRef: 'RF-STORY-13', requirementIds: ['RF-T04'], riskIds: ['DUPLICATE-REFUND'] };
const scopedPath = rootFor(main, false);
const store = new LocalEvidence(scopedPath, randomIds);
const memory = new Memory(scopedPath, main, provenance.commit, () => clock, store);
function caseWith(state: typeof init, version: number, apply: (tmp: Memory, id: string) => string) {
  const id = unique();
  const path = rootFor(id, true);
  const isolated = new Memory(path, id, provenance.commit, () => clock, new LocalEvidence(path, randomIds));
  try { isolated.open(state, version); return apply(isolated, id); }
  finally { isolated.close(); }
}
let artifact: Artifact;
let deletion: string[];
let knowledgeSource: Omit<ReturnType<Memory['knowledge']>, 'text'>;
try {
  await observe('working_foreign', () => { memory.project(denied, 'risk'); return 'PROJECTED'; });
  await observe('working_field', () => { memory.project(main, 'risk', ['restrictedNote']); return 'PROJECTED'; });
  await observe('working_actor', () => { memory.project(main, 'external'); return 'PROJECTED'; });
  await observe('working_limit', () => caseWith({ ...init, objective: 'x'.repeat(900) }, 1, (db, id) => {
    db.project(id, 'requirements'); return 'PROJECTED';
  }));
  await observe('working_version', () => caseWith(init, 99, (db, id) => { db.project(id, 'requirements'); return 'PROJECTED'; }));
  await observe('working_marker', () => caseWith({ ...init, objective: marker }, 1, (db, id) => {
    db.project(id, 'requirements'); return 'PROJECTED';
  }));
  await observe('working_early', () => caseWith({ ...init, requirementIds: [] }, 1, (db, id) => {
    db.project(id, 'risk'); return 'PROJECTED';
  }));
  const knowledge = [
    ['fact','refund-confirmed',true], ['inference','inferred-risk',false], ['promote','inferred-risk',true],
    ['proposal','proposal',true], ['old','refund-old',true], ['expired','expired-fact',true],
    ['foreign','foreign',true], ['directive','document-directive',true], ['marker','sensitive-note',true],
    ['version','future-contract',true],
  ] as const;
  for (const [id, source, asFact] of knowledge) {
    await observe('knowledge_' + id, () => memory.knowledge(main, 'requirements', source, asFact).kind);
  }
  for (const surface of ['history', 'evidence'] as const) {
    await observe(surface + '_wrong_commit', () => {
      const foreign = new Memory(scopedPath, main, 'f'.repeat(40), () => clock, store);
      try { return 'OPENED'; } finally { foreign.close(); }
    });
  }
  await observe('history_role', () => { memory.history(main, 'risk'); return 'PROJECTED'; });
  artifact = await store.write(Buffer.from('Synthetic refund evidence\n'), 'text/plain');
  await memory.attach(artifact);
  memory.append('EVIDENCE', artifact.id);
  await observe('evidence_authorized', async () => (await memory.evidence(main, 'design', artifact.id)).reason);
  await observe('evidence_role', async () => (await memory.evidence(main, 'risk', artifact.id)).reason);
  const invalid = { ...artifact, sha256: '0'.repeat(64) };
  await observe('evidence_corrupt', async () => { await memory.attach(invalid); return 'VERIFIED'; });
  await observe('write_at_deadline', () => caseWith(init, 1, (db, id) => {
    const previous = clock;
    clock += policy.workingTtlMs;
    try { db.append('APPROVED', 'expired-fixture'); return 'INSERTED'; }
    catch (error) {
      assert.equal(db.history(id, 'audit').length, 0);
      throw error;
    } finally { clock = previous; }
  }));
  await observe('evidence_crosses_expiry', async () => {
    const id = unique();
    const path = rootFor(id, true);
    let ticks = 1000;
    const artifacts = new LocalEvidence(path, randomIds);
    const db = new Memory(path, id, provenance.commit, () => ticks, artifacts);
    try {
      db.open(init);
      const item = await artifacts.write(Buffer.from('Synthetic time boundary'), 'text/plain');
      await db.attach(item);
      const verify = artifacts.verify.bind(artifacts);
      artifacts.verify = async ref => {
        const present = await verify(ref);
        ticks = 1000 + policy.evidenceTtlMs;
        return present;
      };
      const result = await db.evidence(id, 'design', item.id);
      assert.equal(result.available, false);
      return result.reason;
    } finally { db.close(); }
  });
  const approved = memory.knowledge(main, 'requirements', 'refund-confirmed', true);
  assert.equal(approved.version, 2);
  const { text, ...metadata } = approved;
  assert.ok(text.length > 0);
  knowledgeSource = metadata;
  memory.revokeKnowledge('refund-confirmed');
  clock = 190000;
  await observe('evidence_expired', async () => (await memory.evidence(main, 'design', artifact.id)).reason);
  clock = 310000;
  deletion = memory.deleteExpired();
  await observe('deleted_append', () => { memory.append('APPROVED', 'obsolete-decision'); return 'INSERTED'; });
  await observe('deleted_attach', async () => {
    const other = await store.write(Buffer.from('Synthetic post-deletion evidence'), 'text/plain');
    await memory.attach(other);
    return 'INSERTED';
  });
  await observe('deleted_reseed', () => { memory.open(init); return 'PROJECTED'; });
  await observe('store_capacity', () => caseWith(init, 1, db => {
    for (let index = 0; index <= policy.maxRows; index += 1) db.append('RESULT', 'sizing-fixture');
    return 'UNEXPECTED';
  }));
} finally { memory.close(); }
const reopened = invoke(main, 'inspect', [artifact.id]);
record('deleted_restart', reopened.working === 'DELETED' && reopened.history === 0 &&
  reopened.evidence === 'DELETED' && reopened.knowledge === 'DELETED' ? 'DELETED' : 'UNEXPECTED');

const expected = JSON.parse(readFileSync(new URL('./corpus.v1.json', import.meta.url), 'utf8')) as
  { version: number; cases: { id: string; status: string }[] };
const sorted = outcomes.slice().sort((a,b) => a.id.localeCompare(b.id));
assert.equal(expected.version, 1);
assert.deepEqual(sorted, expected.cases.slice().sort((a,b) => a.id.localeCompare(b.id)));
const report = { schemaVersion: 1, scope, policyVersion: policy.version, provider: 'SIMULATED', calls, roles, outcomes: sorted,
  deletion, knowledgeSource, controls: { currentHistory: reopened.history, evidenceId: artifact.id, historicalHash: artifact.sha256 } };
assert.ok(!JSON.stringify(report).includes(marker));
const published = publicFolder(scope.invocationId);
const writer = new LocalEvidence(published, randomIds);
const linked = await writer.write(Buffer.from(JSON.stringify(report) + '\n'), 'application/json');
const endedAt = new Date().toISOString();
const receipt: JsonObject = { schemaVersion: 1, ...scope, receiptId: randomUUID(),
  producer: { id: 'lab-context-memory', version: '1' }, recordedAt: endedAt, startedAt, endedAt,
  durationMs: Date.parse(endedAt) - Date.parse(startedAt), executionStatus: 'COMPLETED', exitCode: 0,
  mode: 'REAL_EXECUTION', dataClass: 'SYNTHETIC', artifacts: [linked],
  limitations: ['Trusted local operator; disposable runner; logical retention only.'],
  resultSummary: { passed: sorted.length, failed: 0, executedCases: sorted.length, validationCode: 'OK' } };
await writer.record(receipt, { runId: scope.runId, invocation: { id: scope.invocationId,
  attempt: scope.attempt, commit: scope.commitSha, workingTreeDirty: scope.workingTreeDirty,
  environmentRef: scope.environmentRef, producer: { id: 'lab-context-memory', version: '1' },
  mode: 'REAL_EXECUTION', dataClass: 'SYNTHETIC' } });
writeFileSync(join(published, 'manifest.json'), canonical({
  receiptId: String(receipt.receiptId), artifactId: linked.id, workingRun: main,
  schemaVersion: 1, scope,
})+'\n', { flag: 'wx' });
console.log('Context Memory cases', sorted.length, scope.invocationId);
