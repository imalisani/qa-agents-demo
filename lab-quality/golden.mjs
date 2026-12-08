import { audit } from './audit.mjs';
import { inspectReport } from './report.mjs';
import { decode } from './inputs.mjs';
import { sha256 } from './receipts.mjs';
import dataset from './golden.v1.json' with { type: 'json' };

const requiredIds = new Set(["LAB-001-COMPLETE","LAB-001-EMPTY","LAB-001-MISSING-REPORT","LAB-001-NEGATIVE","LAB-001-FALSE-GREEN","LAB-001-FALSE-REJECTION","LAB-001-COUNTS","LAB-001-DUPLICATE-ROW","LAB-001-DUPLICATE-RECEIPT","LAB-001-HASH","LAB-001-ARTIFACT","LAB-001-RUN","LAB-001-PRODUCER","LAB-001-SCHEMA","LAB-001-SIMULATED","LAB-001-DENIED","LAB-001-TIMEOUT","LAB-001-EXIT-ZERO","LAB-001-EXPIRY","LAB-001-INCOMPLETE-AUDIT","LAB-001-INCONSISTENT-AUDIT","LAB-001-LIMITATION"]);

export function validDataset(candidate = dataset) {
  return candidate.version === 1 && Array.isArray(candidate.cases) && candidate.cases.length === requiredIds.size &&
    new Set(candidate.cases.map(row => row.id)).size === requiredIds.size &&
    candidate.cases.every(row => requiredIds.has(row.id) && row.datasetVersion === candidate.version);
}

const encode = value => Buffer.from(JSON.stringify(value));
const first = (files, select) => [...files.keys()].find(select);

function mutate(files, name) {
  const reportKey = first(files, key => key.endsWith('/conformance-report.json'));
  const receiptKey = first(files, key => key.startsWith('conformance-') && key.endsWith('receipt.json'));
  const receipt = decode(files.get(receiptKey));
  const payloadKey = `${receiptKey.split('/')[0]}/${receipt.artifacts[0].id}.data`;
  const aggregate = decode(files.get(reportKey));
  const payload = decode(files.get(payloadKey));
  const patchReceipt = (group, code, patch) => {
    const key = first(files, key => key.startsWith(group) && key.endsWith('receipt.json') &&
      (!code || decode(files.get(key)).resultSummary.validationCode === code));
    files.set(key, encode({ ...decode(files.get(key)), ...patch }));
  };
  const patchRows = rows => {
    const bytes = encode({ ...payload, rows });
    files.set(payloadKey, bytes);
    files.set(receiptKey, encode({ ...receipt,
      artifacts: [{ ...receipt.artifacts[0], bytes: bytes.length, sha256: sha256(bytes) }],
    }));
  };
  switch (name) {
    case 'empty-suite': patchRows([]); break;
    case 'missing-report': files.delete(reportKey); break;
    case 'missing-negative': patchRows(payload.rows.filter(row => row.id !== 'wire-duplicate')); break;
    case 'false-green': patchRows(payload.rows.map(row => row.id === 'wire-duplicate' ?
      { ...row, stage: 'accepted', code: 'OK' } : row)); break;
    case 'false-rejection': files.set(reportKey, encode({ ...aggregate, verdict: 'FAIL' })); break;
    case 'bad-counts':
      aggregate.results[0].passed++;
      files.set(reportKey, encode(aggregate));
      break;
    case 'duplicate-row': patchRows([...payload.rows, payload.rows[0]]); break;
    case 'duplicate-receipt':
      files.set(`${receiptKey.split('/')[0]}/00000000-0000-0000-0000-000000000000.receipt.json`, files.get(receiptKey));
      break;
    case 'bad-hash':
      files.set(receiptKey, encode({ ...receipt, artifacts: [{ ...receipt.artifacts[0], sha256: '0'.repeat(64) }] }));
      break;
    case 'missing-artifact': files.delete(payloadKey); break;
    case 'different-run': files.set(receiptKey, encode({ ...receipt, runId: '00000000-0000-0000-0000-000000000000' })); break;
    case 'bad-producer': files.set(receiptKey, encode({ ...receipt, producer: { ...receipt.producer, version: '0.0.0' } })); break;
    case 'unknown-contract': files.set(reportKey, encode({ ...aggregate, version: 99 })); break;
    case 'changed-mode': files.set(receiptKey, encode({ ...receipt, mode: 'SIMULATED_EXECUTION' })); break;
    case 'denial-dispatch': patchReceipt('denials-', 'PERMISSION', { exitCode: 0 }); break;
    case 'timeout-success': patchReceipt('resilience-', 'TIMEOUT', { executionStatus: 'COMPLETED', exitCode: 0 }); break;
    case 'invalid-output-success': patchReceipt('invalid-output-', 'OUTPUT_INVALID', { executionStatus: 'COMPLETED' }); break;
    case 'missing-expiry': patchRows(payload.rows.filter(row => row.id !== 'grant-expiry')); break;
    default: throw new Error('UNKNOWN_MUTATION');
  }
}

export function exerciseGolden(scope, platforms, auditedAt, initial) {
  return dataset.cases.map(test => {
    const name = test.input.split(' / ')[1];
    let report = initial;
    let executed = false;
    if (name !== 'unchanged' && initial.verdict === 'NO-GO') {
      return { id: test.id, mutation: name, expectedFinding: test.expectedFinding, expectedVerdict: test.expectedVerdict,
        executed, matched: false, observedFindingCodes: [], observedVerdict: null };
    }
    if (name === 'incomplete-audit') {
      let dropped = false;
      const controls = initial.controls.filter(control => {
        if (dropped || control.code !== 'CASE_OUTCOME') return true;
        dropped = true;
        return false;
      });
      const metrics = { ...initial.metrics, planned: initial.metrics.planned - 1,
        executed: initial.metrics.executed - 1, passed: initial.metrics.passed - 1 };
      report = { ...initial, controls, metrics };
    }
    else if (name === 'missing-limitation') report = { ...initial, limitations: initial.limitations.slice(1) };
    else if (name === 'verdict-conflict') {
      const input = structuredClone(platforms);
      mutate(Object.values(input)[0].files, 'bad-hash');
      report = { ...audit(scope, input, auditedAt), verdict: 'GO' };
    } else if (name !== 'unchanged') {
      const input = structuredClone(platforms);
      mutate(Object.values(input)[0].files, name);
      report = audit(scope, input, auditedAt);
    }
    executed = true;
    const error = inspectReport(report);
    const codes = [...new Set([...report.findings.map(item => item.code), ...(error ? [error] : [])])].sort();
    const verdict = error ? 'NO-GO' : report.verdict;
    const matched = verdict === test.expectedVerdict &&
      (test.expectedFinding ? codes.includes(test.expectedFinding) : codes.length === 0);
    return { id: test.id, mutation: name, expectedFinding: test.expectedFinding, expectedVerdict: test.expectedVerdict,
      executed, matched, observedFindingCodes: codes, observedVerdict: verdict };
  });
}
