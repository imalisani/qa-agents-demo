import { randomUUID } from 'node:crypto';
import { validate, fingerprint, compile, toolShapes } from '../foundation/typescript/contracts.ts';
import { canonical, sha256 } from '../foundation/typescript/json.ts';
import { defaultPolicy, dispatch } from '../foundation/typescript/registry.ts';
import { LocalEvidence } from '../foundation/typescript/evidence.ts';
import { hostClock, randomIds, runDirectory, saveObservation } from '../foundation/typescript/receipts.ts';
import { context, policy, stop, timestamp } from './protocol.mjs';
import { readEffect, transaction } from './storage.mjs';

const shape = compile(toolShapes.execute.input);
const validAction = proposal => proposal && shape(proposal.input) && proposal.input.scenario === 'sum';
const approvedActor = 'local-owner';
const authorizedIdentity = 'refund-harness';
const keyFor = state => sha256(canonical({ runId: state.runId, taskId: state.taskId, fingerprint: state.fingerprint }));

function actorContext(state, env) {
  return { runId: state.runId, taskId: state.taskId, correlationId: state.correlationId, attempt: 1,
    commit: env.provenance.commit, workingTreeDirty: env.provenance.workingTreeDirty,
    environmentRef: policy.environment, permissions: new Set(state.permissions) };
}

function approvalValidation(state, grant) {
  return validate('human-approval', canonical(grant), { ...context(state), now: timestamp(),
    approvals: { principal: authorizedIdentity, approver: approvedActor, fingerprint: state.fingerprint,
      scope: state.proposal.scope } }).code;
}

async function observation(state, env, invocationRef, result, code) {
  const store = new LocalEvidence(env.path, randomIds);
  const ok = Number(Boolean(result && code === 'OK'));
  const { receipt } = await saveObservation(store, actorContext(state, env), invocationRef,
    { id: 'foundation-node', version: process.versions.node }, result, code,
    { executedCases: ok, passed: ok, failed: 0 });
  return receipt.receiptId;
}

async function denied(state, env, code, approvalRef) {
  const invocationRef = randomUUID();
  const receiptRef = await observation(state, env, invocationRef, undefined, code);
  state.denied++;
  state.receipts.push(receiptRef);
  return { code: stop(state, 'DENIED', code), detail: { approvalRef: approvalRef ?? null, invocationRef, receiptRef } };
}

function crashAt(env, spec, where) {
  if (env.interaction !== 'FIXTURE' || spec.crash !== where) return false;
  return env.db.prepare('INSERT OR IGNORE INTO shots (name,pid,launcher) VALUES (?,?,?)').run(where, env.pid, env.launcherPid).changes === 1;
}

function policyDecision(state, env) {
  return defaultPolicy.decide({ capability: state.proposal.capability, context: actorContext(state, env) });
}

export function operations(env) {
  return async (node, state, spec, response) => {
    if (node === 'policy') {
      const decision = policyDecision(state, env);
      if (!decision.allowed) return denied(state, env, decision.reason);
      if (!validAction(state.proposal)) return denied(state, env, 'INPUT_INVALID');
      const created = Date.now() - (spec.decision === 'expired' ? policy.approvalMs + 1000 : 0);
      state.request = { id: randomUUID(), issuedAt: new Date(created).toISOString(),
        expiresAt: new Date(created + policy.approvalMs).toISOString() };
      state.status = 'WAITING_APPROVAL';
      return { code: 'APPROVAL_REQUESTED', detail: { approvalRef: state.request.id, actionFingerprint: state.fingerprint } };
    }
    if (node === 'approval') {
      const id = state.request.id;
      if (!response || response.requestId !== id || response.actor !== approvedActor ||
        response.fingerprint !== state.fingerprint || response.inputValue !== state.proposal.input.value ||
        !['approve', 'reject'].includes(response.decision)) return denied(state, env, 'APPROVAL_MISMATCH', id);
      const grant = { schemaVersion: 1, approvalId: id, runId: state.runId, taskId: state.taskId,
        authorizedScope: state.proposal.scope, actionFingerprint: state.fingerprint, authorizedIdentity,
        approvedBy: response.actor, issuedAt: state.request.issuedAt, expiresAt: state.request.expiresAt,
        status: response.decision === 'approve' ? 'APPROVED' : 'DENIED', conditions: { maxUses: 1 }, consumptionLog: [] };
      const validity = approvalValidation(state, grant);
      if (validity !== 'OK') return denied(state, env, validity, id);
      state.approvals.push(grant);
      state.decisions.push({ approvalId: id, source: env.interaction, decision: response.decision });
      if (grant.status === 'DENIED') return denied(state, env, 'HUMAN_REJECTED', id);
      state.status = 'RUNNING';
      return { code: 'APPROVED', detail: { approvalRef: id, interaction: env.interaction, actionFingerprint: state.fingerprint } };
    }
    if (node === 'prepare') {
      const grant = state.approvals.at(-1);
      if (!grant || grant.status !== 'APPROVED' || fingerprint(state.proposal) !== state.fingerprint ||
          approvalValidation(state, grant) !== 'OK') return denied(state, env, 'APPROVAL_INVALID', grant?.approvalId);
      if (state.invocations >= policy.invocations || !policyDecision(state, env).allowed || !validAction(state.proposal)) {
        return denied(state, env, 'EXECUTION_FORBIDDEN', grant.approvalId);
      }
      state.intent = { key: keyFor(state), invocationId: randomUUID() };
      return { code: 'EXECUTION_PREPARED', detail: { approvalRef: grant.approvalId, invocationRef: state.intent.invocationId } };
    }
    const { db } = env;
    const { key, invocationId } = state.intent;
    const grant = state.approvals.at(-1);
    const detail = { approvalRef: grant.approvalId, invocationRef: invocationId };
    if (key !== keyFor(state) || fingerprint(state.proposal) !== state.fingerprint) {
      return { code: stop(state, 'UNCERTAIN_EFFECT', 'INTENT_MISMATCH'), detail };
    }
    if (node === 'effect') {
      const authority = db.prepare('SELECT * FROM grants WHERE id=?').get(grant?.approvalId ?? '');
      if (!authority || authority.fingerprint !== state.fingerprint || authority.grant !== canonical(grant) ||
          !validAction(state.proposal) || !policyDecision(state, env).allowed) {
        return { code: stop(state, 'UNCERTAIN_EFFECT', 'EFFECT_AUTHORITY'), detail };
      }
      const found = db.prepare('SELECT * FROM intent WHERE key=?').get(key);
      if (found) {
        const effect = readEffect(db, key);
        if (found.fingerprint !== state.fingerprint || found.approval !== grant.approvalId ||
            found.invocation !== invocationId || !effect) return { code: stop(state, 'UNCERTAIN_EFFECT', 'UNCONFIRMED_INTENT'), detail };
        state.status = 'RECOVERING';
        return { code: 'EFFECT_OBSERVED_ON_RECOVERY', detail: { ...detail, receiptRef: effect.receipt } };
      }
      if (env.signal.aborted) return denied(state, env, 'CANCELLED_BEFORE_START', grant.approvalId);
      const approvalCode = approvalValidation(state, grant);
      if (approvalCode !== 'OK' || grant.status !== 'APPROVED') return denied(state, env, approvalCode, grant.approvalId);
      if (crashAt(env, spec, 'before')) return { crash: true };
      transaction(db, () => db.prepare('INSERT INTO intent (key,fingerprint,approval,invocation,consumed) VALUES (?,?,?,?,?)')
        .run(key, state.fingerprint, grant.approvalId, invocationId, timestamp()));
      if (crashAt(env, spec, 'after-intent')) return { crash: true };
      const scratch = await runDirectory('harness-tool');
      const dispatched = await dispatch(state.proposal.capability, canonical(state.proposal.input), actorContext(state, env),
        scratch, hostClock, invocationId, env.signal);
      const code = dispatched.result?.reason ?? dispatched.decision;
      const receiptRef = await observation(state, env, invocationId, dispatched.result, code);
      if (code !== 'OK' || !dispatched.output || !dispatched.invocation ||
          dispatched.invocation.idempotencyKey !== state.fingerprint) {
        state.receipts.push(receiptRef);
        return { code: stop(state, 'FAILED', 'TOOL_FAILED'), detail: { ...detail, receiptRef } };
      }
      transaction(db, () => db.prepare('INSERT INTO effects VALUES (?,?,?,?)')
        .run(key, dispatched.output.sum, receiptRef, env.pid));
      if (crashAt(env, spec, 'after-effect')) return { crash: true };
      return { code: 'EFFECT_COMMITTED', detail: { ...detail, receiptRef } };
    }
    if (node === 'reconcile') {
      const effect = readEffect(db, key);
      if (!effect) return { code: stop(state, 'UNCERTAIN_EFFECT', 'EFFECT_UNAVAILABLE'), detail };
      const intent = db.prepare('SELECT * FROM intent WHERE key=?').get(key);
      if (!intent || intent.approval !== grant.approvalId || intent.invocation !== invocationId) {
        return { code: stop(state, 'UNCERTAIN_EFFECT', 'INTENT_MISMATCH'), detail };
      }
      const consumed = { ...grant, status: 'CONSUMED', consumptionLog: [{ invocationId, effectKey: key, at: intent.consumed }] };
      if (approvalValidation(state, consumed) !== 'OK') {
        return { code: stop(state, 'UNCERTAIN_EFFECT', 'CONSUMPTION_INVALID'), detail };
      }
      db.prepare('UPDATE intent SET recorded=1 WHERE key=?').run(key);
      state.approvals[state.approvals.length - 1] = consumed;
      state.invocations = 1;
      state.receipts.push(effect.receipt);
      state.result = { sum: effect.value, effectKey: key };
      return { code: stop(state, 'COMPLETED', 'OK'), detail: { ...detail, receiptRef: effect.receipt } };
    }
    throw new Error('UNEXPECTED_NODE');
  };
}

export function afterRecord(db, env, spec, where = 'after-record') {
  return crashAt({ ...env, db }, spec, where);
}
