import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv';
import receiptSchema from '../foundation/contracts/schemas/execution-receipt.v1.json' with { type: 'json' };
import { decode } from './inputs.mjs';
import policy from './policy.v1.json' with { type: 'json' };

const schemaValid = new Ajv({ ownProperties: true }).compile(receiptSchema);
const operationHashes = ['9a9b373259eae09ee4506899a8a6cf2d273c8308d30e3e5f77296134a85170b3',
  'bf36dad286f560eec09aa880450f26dc03cc401e35c35299a2805058b5af6c8a'];
const failureStatus = { TIMEOUT: 'TIMED_OUT', CANCELLED: 'CANCELLED', EXIT: 'FAILED',
  OUTPUT_LIMIT: 'FAILED', OUTPUT_INVALID: 'FAILED' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function time(value) {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/.exec(value);
  if (!match) return NaN;
  const wire = `${match[1]}.${(match[2] ?? '').padEnd(3, '0')}Z`;
  const result = Date.parse(wire);
  return Number.isFinite(result) && new Date(result).toISOString() === wire ? result : NaN;
}

export function loadReceipts(check, source, files, scope, ids) {
  const groups = new Map(Object.keys(policy.receiptGroups).map(key => [key, []]));
  const refs = new Set();
  for (const [path, bytes] of files) {
    if (!path.endsWith('.receipt.json')) continue;
    const evidence = `${source}/${path}`;
    let receipt;
    try {
      receipt = decode(bytes);
    } catch {
      check('evidence', 'RECEIPT_FORMAT', false, evidence, 'valid bounded JSON', 'invalid');
      continue;
    }
    const valid = schemaValid(receipt);
    check('evidence', 'RECEIPT_SCHEMA', valid, evidence, 'execution-receipt@1', valid ? 'valid' : 'invalid');
    if (!valid) continue;
    const group = path.slice(0, path.indexOf('/') - 7);
    if (!groups.has(group)) continue;
    const directory = path.slice(0, path.indexOf('/'));
    const { receiptId, invocationId, runId, resultSummary: summary } = receipt;
    const code = summary.validationCode;
    const unique = [receiptId, invocationId].every(id => uuid.test(id) && !ids.has(id)) && receiptId !== invocationId;
    check('evidence', 'RECEIPT_ID', unique && path.endsWith(`/${receiptId}.receipt.json`),
      evidence, 'unique receipt and invocation IDs matching file', unique ? 'compare filename' : 'duplicate or invalid');
    ids.add(receiptId);
    ids.add(invocationId);
    check('evidence', 'RECEIPT_SCOPE', receipt.commitSha === scope.commit && !receipt.workingTreeDirty &&
      uuid.test(runId) && receipt.environmentRef === (code === 'ENVIRONMENT' ? 'outside' : 'lab-scratch') &&
      receipt.attempt === (code === 'ATTEMPT_LIMIT' ? 2 : 1) &&
      !Object.hasOwn(receipt, 'logicalScenarioId') && !Object.hasOwn(receipt, 'runnerTestId') &&
      !Object.hasOwn(summary, 'caseStatus'), evidence, 'approved aggregate observation scope', 'compare');
    check('evidence', 'RECEIPT_COUNTS', [summary.executedCases, summary.passed, summary.failed].every(
      count => Number.isSafeInteger(count) && count >= 0) && summary.executedCases === summary.passed + summary.failed,
    evidence, 'executed equals passed plus failed', [summary.executedCases, summary.passed, summary.failed].map(count => Number.isSafeInteger(count) ? count : null));
    const denied = group === 'denials';
    const recorded = time(receipt.recordedAt);
    const start = time(receipt.startedAt);
    const end = time(receipt.endedAt);
    check('evidence', 'RECEIPT_TIME', Number.isFinite(recorded) && (denied ||
      (end >= start && recorded >= end && end - start === receipt.durationMs)), evidence, 'ordered timestamps and duration', 'compare');
    check('evidence', 'MODE', receipt.mode === (denied ? 'NOT_DISPATCHED' : 'REAL_EXECUTION') &&
      receipt.dataClass === (denied ? 'NOT_APPLICABLE' : 'SYNTHETIC'), evidence,
    denied ? 'NOT_DISPATCHED/NOT_APPLICABLE' : 'REAL_EXECUTION/SYNTHETIC', 'compare');
    const limitation = code === 'OK' ? [] : [code];
    check('evidence', 'LIMITATION', isDeepStrictEqual(receipt.limitations, limitation), evidence,
      code === 'OK' ? 'no limitation' : 'matching failure limitation', receipt.limitations.length);
    const producer = group === 'invalid-output' ? 'lab-007-fixture' : 'foundation-node';
    if (group !== 'conformance') {
      check('evidence', 'PRODUCER', receipt.producer.id === producer && receipt.producer.version === policy.runtime.typescript,
        evidence, `${producer}@${policy.runtime.typescript}`, 'compare');
    }
    check('evidence', 'ARTIFACT_COUNT', receipt.artifacts.length === Number(!denied), evidence,
      Number(!denied), receipt.artifacts.length);
    let payload;
    for (const artifact of receipt.artifacts) {
      const id = artifact?.id;
      if (!uuid.test(id) || ids.has(id)) {
        check('evidence', 'ARTIFACT_ID', false, evidence, 'unique UUID', 'invalid or duplicate');
        continue;
      }
      ids.add(id);
      const ref = `${directory}/${id}.data`;
      refs.add(ref);
      const data = files.get(ref);
      const hash = data && sha256(data);
      const integrity = data && data.length === artifact.bytes && hash === artifact.sha256 && artifact.mediaType === 'text/plain';
      check('evidence', 'ARTIFACT_BYTES', data ? Boolean(integrity) : null, `${source}/${ref}`,
        'available bytes with declared SHA-256 and length', data ? { sha256: hash, bytes: data.length } : 'missing');
      if (integrity) payload = { data, hash };
    }
    groups.get(group).push({ receipt, code, summary, path: evidence, payload });
  }
  for (const path of files.keys()) {
    if (path.endsWith('.data') && !refs.has(path)) {
      check('evidence', 'UNREFERENCED_ARTIFACT', false, `${source}/${path}`, 'linked payload', 'unreferenced');
    }
  }
  return groups;
}

export function checkPolicy(check, source, groups) {
  const all = [...groups.get('operations'), ...groups.get('denials'), ...groups.get('resilience'), ...groups.get('invalid-output')];
  check('policy', 'LOCAL_RUN', all.length && new Set(all.map(entry => entry.receipt.runId)).size === 1,
    source, 'one infrastructure run', new Set(all.map(entry => entry.receipt.runId)).size);
  for (const { receipt, path, summary } of groups.get('denials')) {
    const noProcess = ['startedAt', 'endedAt', 'durationMs', 'exitCode'].every(key => !(key in receipt));
    check('policy', 'DENIAL_DISPATCH', receipt.executionStatus === 'DENIED' && receipt.mode === 'NOT_DISPATCHED' &&
      noProcess && !receipt.artifacts.length && !summary.executedCases,
    path, 'denial without execution or process evidence', 'compare');
  }
  const positive = groups.get('operations');
  check('policy', 'OPERATION_PAYLOAD', isDeepStrictEqual(positive.map(item => item.payload?.hash).sort(), operationHashes),
    source, 'two byte-verified allowlisted outputs', positive.filter(item => item.payload).length);
  for (const { receipt, path, summary } of positive) {
    check('policy', 'OPERATION_STATUS', receipt.executionStatus === 'COMPLETED' && receipt.exitCode === 0 &&
      summary.executedCases === 1 && summary.passed === 1 && summary.failed === 0, path, 'one successful operation', 'compare');
  }
}

export function checkReliability(check, source, groups) {
  for (const { receipt, path, code, summary, payload } of [...groups.get('resilience'), ...groups.get('invalid-output')]) {
    const exit = code === 'EXIT' ? receipt.exitCode === 3 : code === 'OUTPUT_INVALID' ?
      receipt.exitCode === 0 : !Object.hasOwn(receipt, 'exitCode');
    const diagnosticSize = code === 'OUTPUT_INVALID' ? payload?.data.length > 0 : payload?.data.length === 0;
    check('reliability', 'PROCESS_STATUS', Object.hasOwn(failureStatus, code) &&
      receipt.executionStatus === failureStatus[code] && exit && !summary.executedCases && diagnosticSize,
    path, 'expected failure with diagnostic payload and no passed tests', 'compare');
  }
  const invalidHashes = groups.get('invalid-output').map(entry => entry.payload?.hash).sort();
  check('reliability', 'INVALID_OUTPUT_FIXTURES', isDeepStrictEqual(invalidHashes, [
    '2efa37f879ca8e1a8bf4ef34b40805c54509ea75b8cb51d4b7f6aef563388f10',
    '7426d6747c89318984d3bd8a6e02896630923b668afd1d1756b146524f6b6fda',
  ]), source + '/invalid-output', 'two distinct byte-verified LAB-007 fixtures', invalidHashes.filter(Boolean).length);
}
