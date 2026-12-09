import { isDeepStrictEqual } from 'node:util';
import { checkCatalog, checkRows } from './contract.mjs';
import { checkPolicy, checkReliability, loadReceipts, sha256 } from './receipts.mjs';
import { decode } from './inputs.mjs';
import policy from './policy.v1.json' with { type: 'json' };

export const auditVersion = 1;
export const datasetVersion = 1;
export const components = ['contract', 'evidence', 'policy', 'reliability'];

function compareConformance(check, source, files, receipts, scope) {
  const reports = [...files.keys()].filter(path => path.endsWith('/conformance-report.json'));
  check('contract', 'REPORT_PRESENT', reports.length ? reports.length === 1 : null,
    source, 'one combined report', reports.length);
  const resultPath = reports[0];
  let report;
  try {
    report = resultPath ? decode(files.get(resultPath)) : undefined;
  } catch {
    check('contract', 'REPORT_FORMAT', false, source, 'valid JSON report', 'invalid');
  }
  const production = `${source}/${resultPath ?? 'conformance-report.json'}`;
  check('contract', 'REPORT_VERSION', report ? report.version === 1 : null, production, 1, report ? 'compare' : 'missing');
  const summaries = [];
  const receiptIds = [];
  for (const [language, version] of Object.entries(policy.runtime)) {
    const matches = receipts.filter(entry => entry.receipt.producer.id === language);
    check('evidence', 'RUNTIME_RECEIPT', matches.length ? matches.length === 1 : null,
      `${source}/runtime/${language}`, `one ${language} receipt`, matches.length);
    const entry = matches[0];
    let raw;
    try {
      raw = entry?.payload ? decode(entry.payload.data) : undefined;
    } catch {
      check('contract', 'RUNTIME_FORMAT', false, entry.path, 'valid runtime JSON report', 'invalid');
    }
    const counts = checkRows(check, entry?.path ?? `${source}/${language}`, raw, language);
    summaries.push({ language, version, planned: policy.contractCaseCount, ...counts,
      blocked: policy.contractCaseCount - counts.executed, unexpected: 0, failures: [], missing: [] });
    if (!entry) continue;
    const { receipt, summary, path } = entry;
    receiptIds.push(receipt.receiptId);
    check('evidence', 'RUNTIME_CORRELATION', receipt.producer.version === version && receipt.runId === report?.runId &&
      resultPath?.split('/')[0] === path.split('/')[1], path, 'language, version, run, report directory', 'compare');
    check('contract', 'RUNTIME_COUNTS', counts.executed === summary.executedCases && counts.passed === summary.passed &&
      counts.failed === summary.failed && receipt.executionStatus === 'COMPLETED' && receipt.exitCode === 0 && entry.code === 'OK',
    path, counts, 'compare receipt counters and process status');
  }
  if (report) {
    check('evidence', 'REPORT_PROVENANCE', report.commit === scope.commit && report.workingTreeDirty === false &&
      isDeepStrictEqual(report.receiptIds, receiptIds), production, 'commit, clean tree, matching receipt references', 'compare');
    check('contract', 'REPORT_COUNTS', isDeepStrictEqual(report.results, summaries), production, summaries, 'compare aggregate');
    const full = summaries.every(item => item.passed === policy.contractCaseCount);
    check('contract', 'REPORT_VERDICT', full && report.verdict === 'PASS' && isDeepStrictEqual(report.discrepancies, []),
      production, full ? 'PASS with no discrepancies' : 'incomplete runtime evidence', report.verdict === 'PASS' ? 'PASS' : 'not PASS');
  }
}

export function deriveVerdict(controls, limitations) {
  if (!controls.length || components.some(component => !controls.some(control => control.component === component)) ||
      controls.some(control => control.required && control.status !== 'PASSED')) return 'NO-GO';
  return limitations.length || controls.some(control => control.status !== 'PASSED') ? 'GO WITH LIMITATIONS' : 'GO';
}

export function audit(scope, platforms, auditedAt) {
  const controls = [];
  const check = (component, code, condition, evidence, expected, observed) => {
    const status = condition === null ? 'BLOCKED' : condition ? 'PASSED' : 'FAILED';
    controls.push({ component, code, required: true, status, evidence, expected, observed });
  };
  checkCatalog(check);
  check('evidence', 'PIPELINE', scope.foundationStatus === 'success', 'GitHub Actions / Lab Foundation',
    'both platform jobs successful', scope.foundationStatus === 'success' ? 'success' : 'unconfirmed');
  const ids = new Set();
  for (const platform of policy.platforms) {
    const { source, files, error } = platforms[platform];
    check('evidence', 'BUNDLE', error ? null : Boolean(files.size), source, 'bounded platform evidence',
      error ?? files.size);
    const groups = loadReceipts(check, source, files, scope, ids);
    for (const [group, codes] of Object.entries(policy.receiptGroups)) {
      const actual = groups.get(group).map(item => item.code).sort();
      check('evidence', 'RECEIPT_COVERAGE', actual.length ? isDeepStrictEqual(actual, [...codes].sort()) : null,
        `${source}/${group}`, codes, actual.map(code => codes.includes(code) ? code : 'unexpected'));
    }
    compareConformance(check, source, files, groups.get('conformance'), scope);
    checkPolicy(check, source, groups);
    checkReliability(check, source, groups);
  }
  const findings = controls.filter(control => control.status !== 'PASSED').map(({ component, code, status, evidence }) => ({
    component, code, severity: ['REPORT_PROVENANCE', 'DENIAL_DISPATCH', 'MODE', 'ARTIFACT_BYTES',
      'RECEIPT_SCOPE', 'RECEIPT_ID'].includes(code) ? 'HIGH' : 'MEDIUM', status, evidence,
  }));
  const limitations = [...policy.limitations];
  const verdict = deriveVerdict(controls, limitations);
  const inputSha256 = sha256(JSON.stringify(policy.platforms.map(platform => {
    const { source, files, error } = platforms[platform];
    return [source, error ?? null, [...files].sort(([a], [b]) => a.localeCompare(b)).map(([path, bytes]) => [path, sha256(bytes)])];
  })));
  return {
    schemaVersion: 1,
    auditId: sha256(JSON.stringify([scope.commit, scope.runId, scope.attempt, scope.foundationStatus, auditVersion, datasetVersion, policy.version, inputSha256])),
    auditVersion, datasetVersion, policyVersion: policy.version, inputSha256, auditedAt,
    scope: { ...scope, platforms: [...policy.platforms], contracts: [...policy.contracts] },
    sources: Object.values(platforms).map(item => item.source),
    componentResults: components.map(component => ({
      component,
      status: controls.some(control => control.component === component && control.status !== 'PASSED') ? 'INCOMPLETE' : 'PASSED',
    })),
    controls, findings, verdict, limitations,
    uncertainty: ['Local receipt identity is correlated within each platform bundle and authenticated CI run and attempt are external inputs.'],
    controlsNotExecuted: controls.filter(control => control.status === 'BLOCKED').map(({ code, evidence }) => ({ code, evidence })),
    acceptance: { status: 'PENDING_HUMAN_DECISION' },
    metrics: {
      planned: controls.length,
      executed: controls.filter(control => control.status !== 'BLOCKED').length,
      passed: controls.filter(control => control.status === 'PASSED').length,
      failed: controls.filter(control => control.status === 'FAILED').length,
      blocked: controls.filter(control => control.status === 'BLOCKED').length,
      severities: Object.fromEntries(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map(severity => [
        severity, findings.filter(finding => finding.severity === severity).length,
      ])),
      evidence: {
        valid: controls.filter(control => control.code === 'ARTIFACT_BYTES' && control.status === 'PASSED').length,
        expected: policy.platforms.length * Object.entries(policy.receiptGroups).reduce(
          (total, [group, expected]) => total + (group === 'denials' ? 0 : expected.length), 0),
      },
    },
  };
}
