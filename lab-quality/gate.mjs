import { audit } from './audit.mjs';
import { exerciseGolden, validDataset } from './golden.mjs';
import { inspectReport } from './report.mjs';
import { sha256 } from './receipts.mjs';

export function runGate(scope, platforms, auditedAt) {
  const foundation = audit(scope, platforms, auditedAt);
  const integrity = inspectReport(foundation);
  const datasetValid = validDataset();
  const scenarios = datasetValid ? exerciseGolden(scope, platforms, auditedAt, foundation) : [];
  const executed = scenarios.filter(test => test.executed);
  const mutations = executed.filter(test => test.mutation !== 'unchanged');
  const verdict = integrity || foundation.verdict === 'NO-GO' || !datasetValid ||
    !scenarios.every(test => test.executed && test.matched) ? 'NO-GO' : foundation.verdict;
  const goldenSha256 = sha256(JSON.stringify(scenarios));
  const auditReport = { ...foundation, foundationVerdict: foundation.verdict, verdict, goldenSha256 };
  const auditText = JSON.stringify(auditReport, null, 2) + '\n';
  const goldenReport = { schemaVersion: 1, auditId: foundation.auditId, datasetVersion: foundation.datasetVersion, verdict,
    reportIntegrityFinding: integrity, datasetValid, goldenSha256, auditReportSha256: sha256(auditText), scenarios,
    metrics: {
      scenariosPlanned: scenarios.length,
      scenariosExecuted: executed.length,
      mutationsDetected: mutations.filter(test => test.matched).length,
      mutationsExecuted: mutations.length,
      verdictDiscrepancies: executed.filter(test => test.expectedVerdict !== test.observedVerdict).length,
      verdictComparisons: executed.length,
    },
  };
  return { auditReport, auditText, goldenReport };
}
