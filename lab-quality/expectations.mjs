import { createHash } from 'node:crypto';
import policy from './policy.v1.json' with { type: 'json' };

// Audit-owned expectations. The declarations in Foundation are checked against these values.
const groups = [
  ['accepted', 'OK', 'extension-known receipt-test-failure denial-valid simulated-valid grant-consumed-revoked'],
  ['structural', 'SCHEMA', 'state-unknown budget-negative extension-extra input-type hash-invalid receipt-hash-newline id-final-newline'],
  ['structural', 'CONTRACT', 'contract-unknown'],
  ['semantic', 'BUDGET', 'budget-overdraw'],
  ['semantic', 'REFERENCE', 'checkpoint-missing cause-unknown authorization-kind authorization-task authorization-missing-taskId authorization-missing-correlationId'],
  ['semantic', 'TIME', 'timestamp-impossible duration-mismatch'],
  ['semantic', 'AUTHORITY', 'principal-claim status-claim grant-principal authorization-scope authorization-input grant-scope'],
  ['semantic', 'MESSAGE_CONFLICT', 'message-conflict'],
  ['semantic', 'SCOPE', 'bad-correlation attempt-mismatch receipt-dirty-mismatch'],
  ['semantic', 'EVIDENCE', 'receipt-evidence evaluation-missing'],
  ['semantic', 'DUPLICATE_ARTIFACT', 'artifact-duplicate'],
  ['semantic', 'PRODUCER', 'producer-mismatch'],
  ['semantic', 'COUNTS', 'count-mismatch timeout-false-green'],
  ['semantic', 'DENIAL', 'denial-exit'],
  ['semantic', 'MODE', 'simulated-mislabel synthetic-mislabel'],
  ['semantic', 'EXPIRED', 'grant-expiry'],
  ['semantic', 'APPROVAL_STATE', 'grant-consumption'],
  ['semantic', 'METRIC', 'metric-invalid'],
  ['wire', 'DUPLICATE_KEY', 'wire-duplicate wire-nested'],
  ['wire', 'NUMBER', 'wire-int wire-fraction wire-exponent wire-long-integer'],
  ['wire', 'UNICODE', 'wire-unicode'],
  ['wire', 'JSON', 'wire-malformed wire-nonfinite'],
];

const structure = [
  ['valid', 'accepted', 'OK'], ['missing', 'structural', 'SCHEMA'], ['null', 'structural', 'SCHEMA'],
  ['extra', 'structural', 'SCHEMA'], ['version', 'structural', 'VERSION'], ['scope', 'semantic', 'SCOPE'],
];

const canonicalBytes = {
  'digest-order-a': '{"a":[true,null,{"A":"é","x":0}],"z":2}',
  'digest-order-b': '{"a":[true,null,{"A":"é","x":0}],"z":2}',
  'digest-array': '{"a":[null,true,{"A":"é","x":0}],"z":2}',
  'digest-utf16': '{"10":10,"2":2,"z":"\\u000f","😀":2,"":1}',
  'digest-absent': '{}',
  'digest-null': '{"x":null}',
  'digest-fingerprint': '{"algorithm":"jcs-integer-v1","capability":"read","input":{"a":2,"b":1},"scope":{"environmentRef":"local"},"toolId":"tool","toolVersion":"1"}',
};

export function expectedOutcomes() {
  return new Map([
    ...policy.contracts.flatMap(contract => structure.map(([suffix, stage, code]) => [
      `${contract}-${suffix}`, { stage, code },
    ])),
    ...groups.flatMap(([stage, code, ids]) => ids.split(' ').map(id => [id, { stage, code }])),
    ...Object.entries(canonicalBytes).map(([id, bytes]) => [id, {
      stage: 'accepted', code: 'OK', digest: createHash('sha256').update(bytes).digest('hex'),
    }]),
  ]);
}
