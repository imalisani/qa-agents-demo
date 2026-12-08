import { isDeepStrictEqual } from 'node:util';
import { components, auditVersion, datasetVersion } from './audit.mjs';
import { expectedOutcomes } from './expectations.mjs';
import { sha256 } from './receipts.mjs';
import policy from './policy.v1.json' with { type: 'json' };

const expectedCaseIds = [...expectedOutcomes().keys()].sort();
const groupSize = group => policy.receiptGroups[group].length;
const receipts = Object.values(policy.receiptGroups).reduce((count, group) => count + group.length, 0);
const payloads = receipts - groupSize('denials');
const runtime = Object.keys(policy.runtime).length;
const perPlatform = {
  BUNDLE: 1, RECEIPT_COVERAGE: Object.keys(policy.receiptGroups).length,
  REPORT_PRESENT: 1, REPORT_VERSION: 1, REPORT_PROVENANCE: 1, REPORT_COUNTS: 1, REPORT_VERDICT: 1,
  LOCAL_RUN: 1, OPERATION_PAYLOAD: 1, INVALID_OUTPUT_FIXTURES: 1,
  OPERATION_STATUS: groupSize('operations'), DENIAL_DISPATCH: groupSize('denials'),
  PROCESS_STATUS: groupSize('resilience') + groupSize('invalid-output'),
  ARTIFACT_BYTES: payloads, RUNTIME_RECEIPT: runtime, RUNTIME_COUNTS: runtime, RUNTIME_CORRELATION: runtime,
  CASE_OUTCOME: policy.contractCaseCount * runtime,
  ...Object.fromEntries(['RECEIPT_SCHEMA', 'RECEIPT_ID', 'RECEIPT_SCOPE', 'RECEIPT_COUNTS', 'RECEIPT_TIME',
    'MODE', 'LIMITATION', 'ARTIFACT_COUNT', 'PRODUCER'].map(code => [code, receipts])),
};

function completeInventory(controls, sources) {
  for (const source of sources) {
    const selected = controls.filter(control => control.evidence === source ||
      control.evidence.startsWith(`${source}/`));
    if (Object.entries(perPlatform).some(([code, count]) => selected.filter(control => control.code === code).length !== count)) {
      return false;
    }
    const keys = new Set(selected.map(control => JSON.stringify([control.code, control.evidence])));
    if (keys.size !== selected.length || selected.some(control => control.required !== true)) return false;
    const cases = new Map();
    for (const control of selected.filter(item => item.code === 'CASE_OUTCOME')) {
      const [ref, id] = control.evidence.split('#');
      if (!cases.has(ref)) cases.set(ref, []);
      cases.get(ref).push(id);
    }
    const requiredScripts = selected.filter(control => control.code === 'RUNTIME_CORRELATION').map(control => control.evidence).sort();
    if (!isDeepStrictEqual(requiredScripts, [...cases.keys()].sort()) || cases.size !== runtime ||
        [...cases.values()].some(ids => !isDeepStrictEqual([...ids].sort(), expectedCaseIds))) return false;
  }
  const global = controls.filter(control => control.code === 'CATALOG' || control.code === 'PIPELINE');
  return isDeepStrictEqual(global.map(item => item.code).sort(), ['CATALOG', 'PIPELINE']);
}

// Validate the projected record before making any decision. Failure records keep partial controls.
export function inspectReport(report) {
  const { controls, findings, limitations, metrics, componentResults, scope, sources, inputSha256 } = report;
  if (report.schemaVersion !== 1 || !Array.isArray(controls) || !controls.length ||
      !Array.isArray(findings) || !Array.isArray(componentResults) || !scope || !metrics ||
      typeof inputSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(inputSha256) ||
      !isDeepStrictEqual(scope.platforms, policy.platforms) || !isDeepStrictEqual(scope.contracts, policy.contracts) ||
      !isDeepStrictEqual(sources, policy.platforms.map(os => `lab-foundation-${os}-${scope.runId}-${scope.attempt}`)) ||
      report.auditVersion !== auditVersion || report.datasetVersion !== datasetVersion || report.policyVersion !== policy.version ||
      report.auditId !== sha256(JSON.stringify([scope.commit, scope.runId, scope.attempt, scope.foundationStatus, auditVersion, datasetVersion, policy.version, inputSha256])) ||
      components.some(component => !controls.some(control => control.component === component))) return 'AUDIT_INCOMPLETE';
  if (!Array.isArray(limitations) || policy.limitations.some(limit => !limitations.includes(limit))) return 'AUDIT_LIMITATION';
  const failed = controls.filter(control => control.status === 'FAILED');
  const blocked = controls.filter(control => control.status === 'BLOCKED');
  const passed = controls.filter(control => control.status === 'PASSED');
  const invalid = controls.filter(control => control.status !== 'PASSED');
  const componentsObserved = components.map(component => ({
    component, status: invalid.some(control => control.component === component) ? 'INCOMPLETE' : 'PASSED',
  }));
  const blockedRefs = blocked.map(({ code, evidence }) => ({ code, evidence }));
  if (metrics.planned !== controls.length || metrics.executed !== passed.length + failed.length ||
      metrics.passed !== passed.length || metrics.failed !== failed.length || metrics.blocked !== blocked.length ||
      invalid.length + passed.length !== controls.length || findings.length !== invalid.length ||
      !isDeepStrictEqual(componentResults, componentsObserved) || !isDeepStrictEqual(report.controlsNotExecuted, blockedRefs) ||
      metrics.evidence?.expected !== policy.platforms.length * payloads ||
      metrics.evidence?.valid !== passed.filter(control => control.code === 'ARTIFACT_BYTES').length ||
      findings.some((finding, index) => {
        const control = invalid[index];
        return finding.component !== control.component || finding.code !== control.code ||
          finding.evidence !== control.evidence || finding.status !== control.status;
      })) return 'AUDIT_INCOMPLETE';
  const requiredFailed = invalid.some(control => control.required);
  if (!requiredFailed && !completeInventory(controls, sources)) return 'AUDIT_INCOMPLETE';
  const expected = requiredFailed ? 'NO-GO' : limitations.length || invalid.length ? 'GO WITH LIMITATIONS' : 'GO';
  return report.verdict === expected ? null : 'AUDIT_VERDICT';
}
