import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { LocalEvidence } from './evidence.ts';
import type { ChildResult, Clock, TrustedExecutionContext } from './ports.ts';
import type { JsonObject } from './json.ts';

export const hostClock: Clock = { now: () => new Date() };
export const randomIds = { next: randomUUID };

export function checkoutProvenance() {
  const git = (...args: string[]) => execFileSync('git',args,{ encoding:'utf8' }).trim();
  return { commit:git('rev-parse','HEAD'), workingTreeDirty:Boolean(git('status','--porcelain','--untracked-files=normal')) };
}

export async function runDirectory(prefix: string) {
  const root = await realpath('.');
  const evidenceRoot = join(root,'test-results','lab-foundation');
  await mkdir(evidenceRoot, { recursive: true });
  if (await realpath(evidenceRoot) !== evidenceRoot) throw new Error('SCRATCH_LOCATION');
  return mkdtemp(join(resolve(evidenceRoot), prefix + '-'));
}

export async function saveObservation(store: LocalEvidence, context: TrustedExecutionContext, invocationId: string,
  producer: { id: string; version: string }, result: ChildResult | undefined, code: string,
  counts: { executedCases: number; passed: number; failed: number }, clock: Clock = hostClock) {
  const ran = result?.startedAt !== undefined;
  const mode = ran ? 'REAL_EXECUTION' : 'NOT_DISPATCHED';
  const dataClass = ran ? 'SYNTHETIC' : 'NOT_APPLICABLE';
  const artifacts = ran ? [await store.write(result.stdout, 'text/plain')] : [];
  const at = clock.now().toISOString();
  const receipt: JsonObject = {
    schemaVersion:1, receiptId:randomUUID(), runId:context.runId, invocationId, producer,
    commitSha:context.commit, workingTreeDirty:context.workingTreeDirty,
    environmentRef:context.environmentRef, attempt:context.attempt,
    recordedAt:at, executionStatus:ran ? result.state : result ? 'NOT_RUN' : 'DENIED',
    resultSummary:{ ...counts, validationCode:code }, artifacts, mode,
    dataClass,
    limitations:code === 'OK' ? [] : [code],
  };
  if (result?.startedAt) receipt.startedAt = result.startedAt;
  if (result?.endedAt && result.startedAt) {
    receipt.endedAt = result.endedAt;
    receipt.durationMs = Date.parse(result.endedAt) - Date.parse(result.startedAt);
  }
  if (ran && result.exitCode !== undefined) receipt.exitCode = result.exitCode;

  const proof = { runId:context.runId, invocation:{ id:invocationId, attempt:context.attempt,
    producer, mode, commit:context.commit, environmentRef:context.environmentRef,
    workingTreeDirty:context.workingTreeDirty, dataClass } };
  await store.record(receipt, proof);
  return { receipt, proof };
}
