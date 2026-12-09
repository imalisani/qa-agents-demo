import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { canonical, sha256 } from '../foundation/typescript/json.ts';
import { checkoutProvenance } from '../foundation/typescript/receipts.ts';
import { applyNode, approvalRequest, createState, fixture, knownCase, knownRun, policy, statuses } from './protocol.mjs';
import { afterRecord, operations } from './operations.mjs';
import { checkedFile, claim, openRun, release, runPath, transaction } from './storage.mjs';

const steps = ['init', 'requirements', 'risk', 'design', 'policy', 'approval', 'prepare', 'effect', 'reconcile', 'terminate'];
const verbs = ['start', 'inspect', 'resume', 'recover'];
export function commandArgs(args) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true,
    options: Object.fromEntries(['run', 'case', 'decision', 'actor', 'request', 'fingerprint', 'input'].map(key => [key, { type: 'string' }])
      .concat([['fixture', { type: 'boolean', default: false }]])),
  });
  const [command] = positionals;
  if (positionals.length !== 1 || !verbs.includes(command) || !knownRun(values.run)) throw new Error('USAGE');
  const decision = values.decision ? { decision: values.decision, actor: values.actor ?? null, requestId: values.request ?? null,
    fingerprint: values.fingerprint ?? null, inputValue: /^\d{1,4}$/.test(values.input ?? '') ? Number(values.input) : null } : null;
  if (command === 'start' && (!knownCase(values.case) || (!values.fixture && values.case !== 'happy'))) throw new Error('CASE_REQUIRED');
  if (command !== 'start' && (values.case || values.fixture)) throw new Error('UNEXPECTED_START_OPTIONS');
  if (command !== 'resume' && decision) throw new Error('UNEXPECTED_DECISION');
  return { command, runId: values.run, caseId: values.case ?? null, fixtureMode: values.fixture, decision };
}

export function createSession(runtime, arg, pid) {
  const path = runPath(runtime, arg.runId, arg.command === 'start');
  const db = openRun(path);
  const checkpointFile = checkedFile(path, 'checkpoints.sqlite');
  const env = { path, db, pid, launcherPid: pid, runId: arg.runId, caseId: arg.caseId, interaction: arg.fixtureMode ? 'FIXTURE' : 'MANUAL_LOCAL',
    signal: AbortSignal.timeout(policy.wallMs), deadlineMs: performance.now() + policy.wallMs,
    provenance: checkoutProvenance() };
  claim(db, pid, arg, env.provenance);
  return { db, env, checkpointFile };
}

export function ensureRunState(state, runId, fixtureMode) {
  if (!state || state.schemaVersion !== 1 || state.runId !== runId || !knownCase(state.caseId) ||
    (!fixtureMode && state.caseId !== 'happy')) throw new Error('INCOMPATIBLE_CHECKPOINT');
}

export function evaluateCommand(arg, state, pending, next) {
  if (arg.command === 'inspect') return 'inspect';
  if (arg.command === 'start') return 'start';
  if (arg.command === 'resume' && arg.decision && pending && state.status === 'WAITING_APPROVAL') return 'resume';
  if (arg.command === 'recover' && !pending && next.length > 0) return 'recover';
  if (arg.command === 'recover' && !pending && next.length === 0 && statuses.has(state.status)) return 'inspect';
  if (arg.command === 'resume' && !arg.decision && pending) return 'inspect';
  return 'refuse';
}

export function publicSnapshot(state, pending, next, checkpoint, history, arg, pid, runtime, fixtureMode) {
  return { schemaVersion: 1, runtime, launcherPid: pid, engine: 'LANGGRAPH', runId: arg.runId, pid, fixture: fixtureMode,
    resources: { cpuMs: Math.round((process.cpuUsage().user + process.cpuUsage().system) / 1000),
      peakRssKb: process.resourceUsage().maxRSS }, state, pending, next, checkpoint, history, request: pending ? approvalRequest(state) : null };
}

function nextNode(node, record) {
  if (node === 'terminate') return 'END';
  if (statuses.has(record.status)) return 'terminate';
  return steps[steps.indexOf(node) + 1];
}

export async function invokeNode(session, node, state, response) {
  const { db, env } = session;
  if (!steps.includes(node) || !Number.isSafeInteger(state?.revision) || state.revision < 0 ||
      state.revision > policy.steps + 2 || state.runId !== env.runId) throw new Error('INVALID_NODE');
  const inputHash = sha256(canonical(state));
  const known = db.prepare('SELECT * FROM steps WHERE revision=?').get(state.revision);
  const owner = db.prepare('SELECT * FROM owner WHERE id=1').get();
  if (owner?.pid !== env.pid || owner.command === 'inspect') throw new Error('RUN_AUTHORITY');
  if (node === 'approval' && !known && (owner.command !== 'resume' ||
      !owner.decision || canonical(JSON.parse(owner.decision)) !== canonical(response))) throw new Error('DECISION_AUTHORITY');
  if (known) {
    if (known.node !== node || known.inputHash !== inputHash) throw new Error('STEP_CONFLICT');
    return JSON.parse(known.result);
  }
  const frontier = db.prepare('SELECT * FROM control WHERE id=1').get();
  if (frontier?.next !== node || frontier.stateHash !== inputHash) throw new Error('TRANSITION_AUTHORITY');
  if (node === 'terminate' && state.status === 'COMPLETED' &&
      afterRecord(db, env, fixture.scenarios[state.caseId], 'before-terminate')) return { crash: true };
  const next = await applyNode(state, node, env, operations(env), response);
  if (next.crash) return next;
  transaction(db, () => {
    db.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(state.revision, node, inputHash, canonical(next));
    const grant = next.approvals.at(-1);
    if (node === 'approval' && grant?.status === 'APPROVED') {
      db.prepare('INSERT INTO grants VALUES (?,?,?)').run(grant.approvalId, next.fingerprint, canonical(grant));
    }
    db.prepare('UPDATE control SET next=?,stateHash=? WHERE id=1').run(nextNode(node, next), sha256(canonical(next)));
  });
  return next;
}

export function closeSession(session) {
  release(session.db, session.env.pid);
  session.db.close();
}

export function marker(session, state) {
  if (!state || state.status !== 'COMPLETED') return false;
  return afterRecord(session.db, session.env, fixture.scenarios[state.caseId]);
}

export function saveSessionMeta(session, fixtureMode) {
  session.db.prepare("INSERT INTO control VALUES (1,'init',?)").run(sha256(canonical(createState(session.env))));
  writeFileSync(join(session.env.path, 'scope.json'), JSON.stringify({ fixtureMode, scopeId: randomUUID(), owner: localPrincipal(), version: 1 }),
    { flag: 'wx', mode: 0o600 });
}

function localPrincipal() {
  const { username, uid, homedir } = userInfo();
  return sha256(canonical({ platform: process.platform, username, uid, homedir }));
}

export function readSessionMeta(path) {
  const file = join(path, 'scope.json');
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024) throw new Error('SCOPE_METADATA');
  const value = JSON.parse(readFileSync(file, 'utf8'));
  if (value.version !== 1 || typeof value.fixtureMode !== 'boolean' || value.owner !== localPrincipal()) throw new Error('SCOPE_METADATA');
  return value;
}

export { createState, policy };
