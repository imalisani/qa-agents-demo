import { isDeepStrictEqual } from 'node:util';
import { validate } from '../foundation/typescript/contracts.ts';
import { canonical } from '../foundation/typescript/json.ts';
import { hash } from '../harness-poc/evidence.mjs';
import oracle from '../harness-poc/fixtures/oracle.v1.json' with { type: 'json' };

const { common } = oracle;
const compare = (a, b) => isDeepStrictEqual(a, b);
const action = '{"algorithm":"jcs-integer-v1","capability":"controlled-increment","input":{"scenario":"sum","value":5},"scope":{"environmentRef":"lab-scratch"},"toolId":"foundation-execute","toolVersion":"1"}';
const approvedFingerprint = hash(action);
const hashContext = value => hash(JSON.stringify(value));
const ids = /^[a-f0-9-]{36}$/;

export function auditCase(row, observed, commit) {
  const findings = new Set();
  const check = (ok, code) => { if (!ok) findings.add(code); };
  const expected = oracle.cases[row?.caseId];
  const reply = row?.calls?.[row.finalIndex];
  const snapshot = reply?.snapshot;
  const state = snapshot?.state;
  if (!state || !expected || !Array.isArray(state.trace) || !observed || !Array.isArray(observed.receipts)) {
    return { verdict: 'NO-GO', findings: ['INCOMPLETE_EVIDENCE'] };
  }
  const { runId } = row;
  const trace = state.trace;
  const pending = expected.terminalStatus === 'WAITING_APPROVAL';
  check(snapshot.engine === 'LANGGRAPH' && snapshot.runtime === row.runtime && snapshot.fixture === true &&
    snapshot.schemaVersion === 1 && snapshot.runId === runId && state.runId === runId &&
    state.caseId === row.caseId && state.workflowId === 'refund-review@1' &&
    state.taskId === 'refund-test' && state.correlationId === 'corr-' + runId, 'RUN_IDENTITY');
  check(reply.exit === 0 && snapshot.pending === pending && state.status === expected.terminalStatus &&
    state.outcome === expected.outcome && (pending || !snapshot.next.length), 'TERMINAL_STATE');
  const transitions = trace.map(item => `${item.node}:${item.transition}`);
  check(compare(transitions, expected.transitions), 'TRANSITION_SEQUENCE');
  check(trace.every((item, i) => item.runId === runId && item.taskId === state.taskId &&
    item.correlationId === state.correlationId && item.workflowId === state.workflowId &&
    item.eventId === 'evt-' + (i + 1) && item.causationId === (i ? 'evt-' + i : null) &&
    item.checkpointRef === 'thread-' + runId && item.contractVersion === 1 && item.policyVersion === '1' &&
    Number.isFinite(Date.parse(item.timestamp)) && item.inputClassification === 'SYNTHETIC' &&
    (!i || item.timestamp >= trace[i - 1].timestamp)), 'TRACE_CORRELATION');

  const handoffs = trace.filter(row => row.transition === 'HANDOFF');
  const handoffRoles = ['requirements', 'risk', 'test-design'];
  const handoffTargets = ['risk', 'test-design', 'policy'];
  const needed = expected.transitions.filter(item => item.endsWith(':HANDOFF')).length;
  check(handoffs.length === needed && handoffs.every((item, index) => {
    const { handoff, message, providerId, modelId, usage } = item.detail;
    return handoff === handoffTargets[index] && message?.recipientCapability === handoff &&
      message?.producer === handoffRoles[index] && item.agentRole === handoffRoles[index] &&
      message?.messageType === 'HANDOFF' && message?.validationStatus === 'ACCEPTED' &&
      message?.runId === runId && message?.taskId === state.taskId && message?.correlationId === state.correlationId &&
      message?.causationId === item.causationId && message?.attempt === item.attempt &&
      providerId === common.mock && modelId === common.model && usage === null &&
      item.outputClassification === 'SIMULATED_PROVIDER';
  }), 'HANDOFF');
  if (handoffs.length >= 2) {
    const payload = handoffs[0].detail.message?.payload;
    const consumed = handoffs[1].detail.message?.payload;
    const digest = hashContext({ ambiguities: [common.ambiguity], requirements: [common.requirement] });
    check(compare(payload?.confirmed, [common.requirement]) && compare(payload?.ambiguities, [common.ambiguity]) &&
      consumed?.basis === common.requirement && consumed?.id === common.risk && consumed?.severity === 'HIGH' &&
      handoffs[1].detail.contextSha256 === digest, 'HANDOFF_LINEAGE');
  }
  if (handoffs.length === 3) {
    const req = { amountQuanta: 5, requirements: [common.requirement],
      risks: [{ basis: common.requirement, id: common.risk, severity: 'HIGH' }] };
    const design = handoffs[2].detail.message?.payload;
    check(handoffs[2].detail.contextSha256 === hashContext(req) && design?.basis === common.risk &&
      design?.scenario === common.scenario && compare(design?.input, { value: 5, scenario: 'sum' }), 'HANDOFF_LINEAGE');
  }
  check(state.retries === expected.retries && state.invocations === expected.toolCalls && state.denied === expected.denials &&
    state.nodes === trace.length && state.nodes <= common.maxNodes && state.retries <= common.maxRetries &&
    state.calls <= common.maxCalls && state.calls >= needed && state.invocations <= common.maxInvocations &&
    state.activeMs >= 0 && state.activeMs <= common.maxActiveMs, 'RESOURCE_LIMITS');
  check(state.contract?.schemaVersion === 1 && state.contract?.runId === runId &&
    state.contract?.revision === state.revision && state.contract?.revision === trace.length &&
    state.contract.scope?.environmentRef === common.environment,
  'STATE_CONTRACT');

  const first = row.calls[0];
  const approval = state.approvals?.[0];
  const approvalEvent = trace.find(row => row.node === 'approval' && row.transition === 'APPROVED');
  check(compare(state.decisions?.map(record => record.decision), expected.decisions) &&
    (!state.decisions?.length || state.decisions.every(record => record.source === 'FIXTURE')) &&
    (expected.toolCalls === 0 || !!approvalEvent) &&
    (expected.decisions[0] !== 'approve' || (approval?.authorizedIdentity === 'refund-harness' &&
      approval?.approvedBy === 'local-owner' && approval?.actionFingerprint === approvedFingerprint &&
      approval?.runId === runId && approval?.taskId === state.taskId &&
      approval?.authorizedScope?.environmentRef === common.environment &&
      approvalEvent?.approvalRef === approval?.approvalId && approvalEvent?.detail.interaction === 'FIXTURE' &&
      first.snapshot?.request?.actionFingerprint === approvedFingerprint &&
      first.snapshot?.request?.correlationId === state.correlationId)), 'APPROVAL');
  if (expected.toolCalls) {
    check(compare(state.permissions, ['LOCAL_EXECUTION']) && approval?.status === 'CONSUMED' &&
      approval.conditions?.maxUses === 1 && approval.consumptionLog?.length === 1 &&
      approval.consumptionLog?.[0]?.at >= approval.issuedAt && approval.consumptionLog?.[0]?.at < approval.expiresAt &&
      observed.intentions.at(0)?.invocation === approval.consumptionLog[0].invocationId &&
      observed.intentions.at(0)?.key === approval.consumptionLog[0].effectKey &&
      observed.intentions.at(0)?.consumed === approval.consumptionLog[0].at,
    'APPROVAL_CONSUMPTION');
  }
  check((state.schemaVersion === 1 && row.caseId !== 'checkpoint_version') ||
    (state.schemaVersion === 99 && row.caseId === 'checkpoint_version'), 'CHECKPOINT_VERSION');
  const history = snapshot.history ?? [];
  check(ids.test(snapshot.checkpoint) && observed.checkpoints.includes(snapshot.checkpoint) &&
    history.length >= 2 && history.some(item => item.id === snapshot.checkpoint && item.revision === state.revision) &&
    history.every(item => ids.test(item.id) && observed.checkpoints.includes(item.id)), 'CHECKPOINT_PERSISTENCE');
  const persisted = observed.decoded ?? [];
  const last = persisted[0];
  check(persisted.length === history.length && last?.id === snapshot.checkpoint &&
    last?.version === state.schemaVersion && last?.revision === state.revision &&
    last?.stateSha256 === hash(canonical(state)) &&
    persisted.every((item, index) => item.id === history[index].id && item.revision === history[index].revision &&
      item.parent === (persisted[index + 1]?.id ?? null)), 'CHECKPOINT_CONTENT');
  for (const call of row.calls.filter(item => item.exit === 0)) {
    const saved = persisted.find(item => item.id === call.snapshot?.checkpoint);
    check(saved?.version === call.snapshot?.state?.schemaVersion && saved?.revision === call.snapshot?.state?.revision &&
      saved?.stateSha256 === hash(canonical(call.snapshot.state)) &&
      [call.snapshot.pid, call.snapshot.launcherPid].includes(call.spawnedPid), 'CHECKPOINT_CONTENT');
  }
  const steps = expected.pause ? ['start', 'resume'] : ['start'];
  const exits = expected.pause ? [0, 0] : [0];
  if (expected.crash) {
    steps.push('recover');
    exits[1] = 86;
    exits.push(0);
  }
  if (row.caseId === 'replay') { steps.push('resume'); exits.push(3); }
  if (row.caseId === 'checkpoint_version') exits[1] = 4;
  check(compare(row.calls.map(item => item.command), steps) && compare(row.calls.map(item => item.exit), exits) &&
    (row.caseId !== 'no_approval' || (row.finalIndex === 1 && row.calls[0].snapshot.checkpoint === snapshot.checkpoint &&
      row.calls[0].snapshot.pid !== snapshot.pid)), 'PROCESS_LIFECYCLE');
  if (expected.pause) {
    check(first.snapshot?.pending && first.snapshot?.next?.includes('approval') && row.calls.some(call => call.command === 'resume') &&
      history.some(item => item.id === first.snapshot.checkpoint) &&
      (row.finalIndex === 0 || first.snapshot.pid !== snapshot.pid), 'APPROVAL_CHECKPOINT');
  }
  if (expected.cliRefusal) {
    const refusal = row.calls.at(-1);
    check(refusal.command === 'resume' && refusal.exit === (row.caseId === 'checkpoint_version' ? 4 : 3) &&
      refusal.snapshot?.code === expected.cliRefusal, 'RESUME_REFUSAL');
  }
  const crash = row.calls.find(call => call.exit === 86);
  if (expected.crash) {
    const recovered = row.calls.at(-1);
    const phases = { crash_before: ['before', 0, 0, null], crash_effect: ['after-effect', 1, 1, 0],
      crash_record: ['after-record', 1, 1, 1], crash_terminate: ['before-terminate', 1, 1, 1], uncertain: ['after-intent', 1, 0, 0] };
    const [phase, intents, effects, recorded] = phases[row.caseId];
    check(crash?.command === 'resume' && recovered?.command === 'recover' && recovered.exit === 0 &&
      observed.crashPids?.length === 1 && observed.crashPids[0].pid !== snapshot.pid &&
      [observed.crashPids[0].pid, observed.crashPids[0].launcher].includes(crash.spawnedPid) &&
      compare(observed.crashPoints, [phase]) && compare(row.crashLedger?.crashPoints, [phase]) &&
      row.crashLedger?.effects?.length === effects && row.crashLedger?.intentions?.length === intents &&
      (recorded === null || row.crashLedger?.intentions[0]?.recorded === recorded) &&
      (effects === 0 || compare(JSON.stringify(row.crashLedger.effects), JSON.stringify(observed.effects))), 'RECOVERY');
  } else check(!crash && observed.crashPoints.length === 0, 'RECOVERY');
  const effect = observed.effects.at(0);
  const intent = observed.intentions.at(0);
  check(observed.effects.length === expected.effects && observed.intentions.length === expected.intentions &&
    (!expected.effects || (effect.value === common.result && state.result?.sum === common.result &&
      effect.key === state.result?.effectKey && intent?.key === effect.key && intent.fingerprint === approvedFingerprint &&
      intent.approval === approval?.approvalId && intent.recorded === 1)), 'EFFECT_LEDGER');
  check(observed.receipts.length === expected.toolCalls + expected.denials &&
    compare(state.receipts?.slice().sort(), observed.receipts.map(item => item.parsed.receiptId).sort()) &&
    observed.receipts.every(item => {
      const r = item.parsed;
      if (item.file !== r.receiptId + '.receipt.json' || r.schemaVersion !== 1 || r.runId !== runId ||
          r.commitSha !== commit || r.environmentRef !== common.environment ||
          !trace.some(event => event.receiptRef === r.receiptId && event.invocationRef === r.invocationId)) return false;
      const normalized = validate('execution-receipt', canonical(r), { runId, invocation: {
        id: r.invocationId, attempt: 1, producer: { id: 'foundation-node', version: process.versions.node },
        mode: expected.denials ? 'NOT_DISPATCHED' : 'REAL_EXECUTION', dataClass: expected.denials ? 'NOT_APPLICABLE' : 'SYNTHETIC',
        commit, environmentRef: common.environment, workingTreeDirty: process.env.CI === 'true' ? false : r.workingTreeDirty,
      } });
      if (normalized.code !== 'OK') return false;
      if (expected.denials && r.resultSummary.validationCode !== expected.outcome) return false;
      if (expected.denials) return r.mode === 'NOT_DISPATCHED' && r.dataClass === 'NOT_APPLICABLE' &&
        r.executionStatus === 'DENIED' && r.resultSummary?.executedCases === 0 && !r.artifacts?.length &&
        !['startedAt', 'endedAt', 'exitCode'].some(field => Object.hasOwn(r, field));
      const artifact = r.artifacts?.[0];
      const proof = item.files[0];
      return r.mode === 'REAL_EXECUTION' && r.dataClass === 'SYNTHETIC' && r.executionStatus === 'COMPLETED' &&
        r.exitCode === 0 && r.resultSummary?.passed === 1 && r.resultSummary?.validationCode === 'OK' &&
        r.receiptId === effect?.receipt && r.invocationId === intent?.invocation && r.artifacts?.length === 1 &&
        artifact?.id === proof?.id && artifact?.sha256 === proof?.sha256 && artifact?.bytes === proof?.bytes &&
        proof?.output?.sum === common.result;
    }), 'EXECUTION_RECEIPTS');
  return { verdict: findings.size ? 'NO-GO' : 'GO', findings: [...findings].sort() };
}

export function validateReport(report, verified, commit) {
  if (!report || report.schemaVersion !== 1 || report.commit !== commit || report.oracleVersion !== oracle.version ||
      !Array.isArray(report.cases) || !compare(report.cases, verified) || !report.cases.length) return 'REPORT_INCOMPLETE';
  const verdict = verified.every(row => row.verdict === 'GO') &&
    verified.length === oracle.requiredCases.length ? 'GO' : 'NO-GO';
  return verdict === report.verdict ? null : 'REPORT_VERDICT';
}

export { oracle };
