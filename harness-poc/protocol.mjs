import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { validate, fingerprint } from '../foundation/typescript/contracts.ts';
import { canonical, sha256 } from '../foundation/typescript/json.ts';
import fixture from './fixtures/refund.v1.json' with { type: 'json' };

const { policy, userStory } = fixture;
export { fixture, policy };
const caseId = /^[a-z][a-z_]{0,35}$/;
const runIdPattern = /^[a-f0-9]{32}$/;
export const knownRun = id => typeof id === 'string' && runIdPattern.test(id);
export const knownCase = id => typeof id === 'string' && caseId.test(id) && Object.hasOwn(fixture.scenarios, id);
export const statuses = new Set(['COMPLETED', 'DENIED', 'BLOCKED', 'FAILED', 'CANCELLED', 'BUDGET_EXHAUSTED', 'UNCERTAIN_EFFECT']);
export const timestamp = () => new Date().toISOString();

export function createState(env) {
  return { schemaVersion: 1, caseId: env.caseId, runId: env.runId, workflowId: fixture.workflowId,
    taskId: 'refund-test', correlationId: 'corr-' + env.runId, revision: 0, status: 'CREATED', outcome: 'CREATED',
    requirements: [], ambiguities: [], risks: [], scenarios: [], decisions: [], approvals: [], receipts: [], trace: [],
    calls: 0, retries: 0, nodes: 0, invocations: 0, denied: 0, activeMs: 0,
    permissions: fixture.scenarios[env.caseId].permission === false ? [] : ['LOCAL_EXECUTION'],
  };
}

function refs(state) {
  const entries = { 'story-refund': 'requirement-source', 'decision-requirements': 'decision' };
  for (const id of state.requirements) entries[id] = 'requirement';
  for (const id of state.ambiguities) entries[id] = 'ambiguity';
  for (const row of state.trace) entries[row.eventId] = 'event';
  for (const approval of state.approvals) entries[approval.approvalId] = 'approval';
  for (const id of state.receipts) entries[id] = 'receipt';
  return Object.fromEntries(Object.entries(entries).map(([id, type]) => [id, {
    type, runId: state.runId, taskId: state.taskId, correlationId: state.correlationId,
  }]));
}

export function context(state) {
  return { runId: state.runId, taskId: state.taskId, correlationId: state.correlationId, references: refs(state) };
}

function validateState(state) {
  const refsById = context(state);
  const record = {
    schemaVersion: 1, workflowId: state.workflowId, runId: state.runId, taskId: state.taskId, revision: state.revision,
    status: ['DENIED', 'BUDGET_EXHAUSTED', 'UNCERTAIN_EFFECT'].includes(state.status) ? 'BLOCKED' : state.status,
    objective: userStory.objective, scope: { environmentRef: policy.environment },
    confirmedRequirements: state.requirements.map(id => ({ id, sourceRef: { id: 'story-refund', type: 'requirement-source' },
      decisionRef: { id: 'decision-requirements', type: 'decision' } })),
    ambiguities: state.ambiguities.map(id => ({ id, sourceRef: { id: 'story-refund', type: 'requirement-source' }, status: 'OPEN' })),
    risks: state.risks.map(risk => ({ id: risk.id, severity: risk.severity, basisRef: { id: risk.basis, type: 'requirement' } })),
    evidenceRefs: state.receipts.map(id => ({ id, type: 'receipt' })), decisions: state.requirements.length ?
      [{ id: 'decision-requirements', type: 'decision' }] : [],
    approvals: state.approvals.map(approval => ({ id: approval.approvalId, type: 'approval' })),
    budget: { wallMs: { limit: policy.wallMs, reserved: 0, used: Math.min(state.activeMs, policy.wallMs) } },
    policyVersions: { routing: policy.version, permissions: policy.version, quality: policy.version, data: policy.version },
    checkpointRefs: [],
  };
  if (validate('workflow-state', canonical(record), refsById).code !== 'OK') throw new Error('WORKFLOW_STATE_CONTRACT');
  state.contract = record;
}

const roles = { init: 'qa-orchestrator', requirements: 'requirements', risk: 'risk', design: 'test-design',
  policy: 'policy', approval: 'human-approval', prepare: 'execution-control', effect: 'tool-execution',
  reconcile: 'reconciliation', terminate: 'qa-orchestrator' };

export function append(state, node, outcome, detail = {}) {
  const prior = state.trace.at(-1)?.eventId ?? null;
  state.trace.push({ workflowId: state.workflowId, runId: state.runId, taskId: state.taskId,
    correlationId: state.correlationId, eventId: 'evt-' + (state.trace.length + 1), causationId: prior,
    agentRole: roles[node], node, transition: outcome, attempt: detail.attempt ?? 1,
    contractVersion: 1, policyVersion: policy.version, inputClassification: 'SYNTHETIC',
    outputClassification: ['requirements', 'risk', 'design'].includes(node) ? 'SIMULATED_PROVIDER' : 'LOCAL_CONTROL',
    checkpointRef: 'thread-' + state.runId, invocationRef: detail.invocationRef ?? null,
    approvalRef: detail.approvalRef ?? null, receiptRef: detail.receiptRef ?? null, detail, timestamp: timestamp() });
  state.revision++;
}

function stop(state, status, code) {
  state.status = status;
  state.outcome = code;
  return code;
}

const clone = data => structuredClone(data);
const providerFaults = ['malformed','unknown','transient','retry-exhausted','timeout','cancelled',
  'ambiguous','contradiction','invalid-route','cycle','context-limit'];
const providerContext = (state, node) => node === 'requirements' ? userStory
  : node === 'risk' ? { requirements: state.requirements, ambiguities: state.ambiguities }
    : { requirements: state.requirements, risks: state.risks, amountQuanta: userStory.amountQuanta };

export class FixtureProvider {
  identity = fixture.provider.id;
  model = fixture.provider.model;

  respond({ role, context, attempt, fault, signal, deadlineMs }) {
    const response = { providerId: this.identity, modelId: this.model, mode: 'SIMULATED', usage: null };
    if (signal.aborted || fault === 'cancelled') return { ...response, error: 'CANCELLED' };
    if (performance.now() >= deadlineMs || fault === 'timeout') return { ...response, error: 'TIMEOUT' };
    if (fault === 'retry-exhausted' || (fault === 'transient' && attempt === 1)) return { ...response, error: 'TRANSIENT' };
    const base = clone(fixture.provider.responses[role]);
    if (fault === 'malformed') return { ...response, output: null };
    if (fault === 'ambiguous') base.confirmed = [];
    if (fault === 'contradiction') base.confirmed = [...base.ambiguities];
    if (fault === 'unknown') base.capability = 'unregistered-fixture-capability';
    if (fault === 'cycle') base.next = 'requirements';
    if (fault === 'invalid-route') base.next = 'effect';
    if (role === 'risk') base.basis = context.requirements[0];
    if (role === 'design') {
      base.basis = context.risks[0]?.id;
      base.input.value = context.amountQuanta;
    }
    return { ...response, output: base };
  }
}

function runRole(state, node, fault, env) {
  const provider = new FixtureProvider();
  let requestContext = providerContext(state, node);
  if (fault === 'context-limit') requestContext = { padding: 'x'.repeat(policy.contextBytes + 1) };
  if (Buffer.byteLength(canonical(requestContext)) > policy.contextBytes) return { code: stop(state, 'BUDGET_EXHAUSTED', 'CONTEXT_LIMIT') };
  let reply;
  let attempt = 0;
  do {
    if (state.calls >= policy.calls) return { code: stop(state, 'BUDGET_EXHAUSTED', 'CALL_LIMIT') };
    state.calls++;
    attempt++;
    if (attempt > 1) state.retries++;
    reply = provider.respond({ role: node, context: requestContext, attempt, fault,
      deadlineMs: env.deadlineMs, signal: env.signal });
  } while (reply.error === 'TRANSIENT' && attempt <= policy.retries);
  const detail = { attempt, providerId: provider.identity, modelId: provider.model, usage: null };
  if (reply.error) {
    const code = reply.error === 'TRANSIENT' ? 'RETRY_EXHAUSTED' : reply.error;
    return { code: stop(state, code === 'CANCELLED' ? 'CANCELLED' : 'FAILED', code), detail };
  }
  const data = reply.output;
  if (data?.next) return { code: stop(state, 'BLOCKED', data.next === 'requirements' ? 'CYCLE_DENIED' : 'TRANSITION_DENIED'), detail };
  if (!data) return { code: stop(state, 'FAILED', 'ROLE_CONTRACT'), detail };

  const handoff = { requirements: 'risk', risk: 'test-design', design: 'policy' }[node];
  const prior = state.trace.at(-1).eventId;
  const message = { schemaVersion: 1, messageId: randomUUID(), runId: state.runId, taskId: state.taskId,
    correlationId: state.correlationId, causationId: prior, producer: roles[node], recipientCapability: handoff,
    messageType: 'HANDOFF', payload: data, evidenceRefs: [], attempt, timestamp: timestamp(), validationStatus: 'ACCEPTED' };
  const result = validate('agent-message', canonical(message), { ...context(state), principal: roles[node], validationStatus: 'ACCEPTED' });
  if (result.code !== 'OK') return { code: stop(state, 'FAILED', 'MESSAGE_CONTRACT'), detail };
  const lineage = { ...detail, handoff, message, contextSha256: sha256(canonical(requestContext)) };
  if (node === 'requirements') {
    if (!Array.isArray(data.confirmed) || !Array.isArray(data.ambiguities) ||
        data.confirmed.some(id => !userStory.requirements.includes(id) || data.ambiguities.includes(id)) ||
        data.ambiguities.some(id => !userStory.ambiguities.includes(id))) {
      return { code: stop(state, 'BLOCKED', 'CONTRADICTORY_REQUIREMENTS'), detail };
    }
    state.requirements = data.confirmed;
    state.ambiguities = data.ambiguities;
    if (!state.requirements.length) return { code: stop(state, 'BLOCKED', 'AMBIGUOUS_REQUIREMENT'), detail };
  } else if (node === 'risk') {
    if (!state.requirements.includes(data.basis) || !['HIGH', 'MEDIUM', 'LOW'].includes(data.severity) ||
        typeof data.id !== 'string') return { code: stop(state, 'FAILED', 'RISK_CONTRACT'), detail };
    state.risks = [data];
  } else {
    if (data.basis !== state.risks[0]?.id || data.scenario !== 'refund-quantum-check' ||
        !data.input || typeof data.capability !== 'string') return { code: stop(state, 'FAILED', 'DESIGN_CONTRACT'), detail };
    state.scenarios = [data.scenario];
    state.proposal = { toolId: 'foundation-execute', toolVersion: '1', capability: data.capability,
      input: data.input, scope: { environmentRef: policy.environment } };
    state.fingerprint = fingerprint(state.proposal);
  }
  return { code: 'HANDOFF', detail: lineage };
}

export async function applyNode(source, node, env, operations, response) {
  const state = clone(source);
  const spec = fixture.scenarios[state.caseId];
  if (!spec || source.schemaVersion !== 1 || env.runId !== source.runId) throw new Error('INCOMPATIBLE_CHECKPOINT');
  const started = performance.now();
  const terminal = statuses.has(state.status);
  const maxSteps = spec.steps ?? policy.steps;
  state.nodes++;
  let observation;
  if (node === 'terminate') observation = { code: state.outcome === 'CREATED' ? stop(state, 'FAILED', 'INCOMPLETE') : state.outcome };
  else if (terminal) throw new Error('TERMINAL_TRANSITION');
  else if (state.nodes > maxSteps || state.activeMs >= policy.wallMs || started >= env.deadlineMs ||
      (node === 'requirements' && spec.fault === 'wall-budget')) {
    observation = { code: stop(state, 'BUDGET_EXHAUSTED', 'RESOURCE_BUDGET') };
  } else if (node === 'init') {
    state.status = 'RUNNING';
    observation = { code: 'START' };
  } else if (['requirements', 'risk', 'design'].includes(node)) {
    const selected = ['unknown', 'invalid-route', 'cycle'].includes(spec.fault) ? node === 'design' : node === 'requirements';
    observation = runRole(state, node, selected && providerFaults.includes(spec.fault) ? spec.fault : null, env);
  } else {
    observation = await operations(node, state, spec, response);
  }
  if (observation.crash) return { crash: true };
  state.activeMs += Math.round(performance.now() - started);
  append(state, node, observation.code, observation.detail);
  validateState(state);
  if (node === 'policy' && spec.decision === 'bad-checkpoint' && state.status === 'WAITING_APPROVAL') state.schemaVersion = 99;
  return state;
}

export function approvalRequest(state) {
  return { caseId: state.caseId, runId: state.runId, taskId: state.taskId, correlationId: state.correlationId,
    requestId: state.request.id, actionFingerprint: state.fingerprint,
    capability: state.proposal.capability, input: state.proposal.input, scope: state.proposal.scope,
    issuedAt: state.request.issuedAt, expiresAt: state.request.expiresAt };
}

export { stop };
