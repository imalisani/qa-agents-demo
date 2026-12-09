import { readSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { parseJson } from '../foundation/typescript/json.ts';
import { closeSession, commandArgs, createSession, createState, invokeNode, marker, policy, readSessionMeta,
  saveSessionMeta } from './commands.mjs';
import { knownRun } from './protocol.mjs';
import { checkedFile, openRun, runPath } from './storage.mjs';

async function call(request) {
  if (request.pid !== process.ppid) throw new Error('BRIDGE_PARENT');
  if (request.method === 'open') {
    if (!Array.isArray(request.args) || request.args.length > 20 || request.args.some(arg => typeof arg !== 'string')) {
      throw new Error('BRIDGE_ARGUMENTS');
    }
    const args = commandArgs(request.args);
    const session = createSession('python', args, request.pid);
    try {
      if (args.command === 'start') saveSessionMeta(session, args.fixtureMode);
      const metadata = readSessionMeta(session.env.path);
      return { args, metadata: { fixtureMode: metadata.fixtureMode }, checkpoint: session.checkpointFile,
        state: args.command === 'start' ? createState(session.env) : null };
    } catch (error) {
      closeSession(session);
      throw error;
    } finally {
      if (session.db.isOpen) session.db.close();
    }
  }
  if (!knownRun(request.runId)) throw new Error('INVALID_RUN');
  const path = runPath('python', request.runId);
  checkedFile(path, 'checkpoints.sqlite');
  const db = openRun(path);
  try {
    const owner = db.prepare('SELECT pid,commitSha,dirty FROM owner WHERE id=1').get();
    if (owner?.pid !== request.pid) throw new Error('NO_RUN_OWNER');
    const identity = readSessionMeta(path);
    const ms = Number.isSafeInteger(request.remaining) ? Math.min(policy.wallMs, Math.max(0, request.remaining)) : 0;
    const env = { db, path, pid: request.pid, runId: request.runId,
      launcherPid: Number.isSafeInteger(request.launcherPid) && request.launcherPid > 0 ? request.launcherPid : request.pid,
      provenance: { commit: owner.commitSha, workingTreeDirty: Boolean(owner.dirty) },
      interaction: identity.fixtureMode ? 'FIXTURE' : 'MANUAL_LOCAL',
      deadlineMs: performance.now() + ms, signal: AbortSignal.timeout(ms) };
    const session = { db, env };
    if (request.method === 'node') return await invokeNode(session, request.node, request.record, request.response);
    if (request.method === 'marker') {
      const { fixture } = await import('./protocol.mjs');
      if (!Object.hasOwn(fixture.scenarios, request.record?.caseId)) throw new Error('INVALID_CASE');
      return marker(session, request.record);
    }
    if (request.method === 'close') {
      closeSession(session);
      return true;
    }
    throw new Error('INVALID_BRIDGE_REQUEST');
  } finally {
    if (db.isOpen) db.close();
  }
}

try {
  const input = Buffer.alloc(90001);
  let size = 0;
  while (size < input.length) {
    const count = readSync(0, input, size, input.length - size, null);
    if (!count) break;
    size += count;
  }
  if (size === input.length) throw new Error('BRIDGE_ARGUMENT_LIMIT');
  const payload = parseJson(new TextDecoder('utf-8', { fatal: true }).decode(input.subarray(0, size)));
  console.log(JSON.stringify({ result: await call(payload) }));
} catch (error) {
  const code = error instanceof Error && /^[A-Z_]{3,50}$/.test(error.message) ? error.message : 'HARNESS_BRIDGE';
  console.log(JSON.stringify({ code }));
  process.exitCode = 2;
}
