import { readFileSync } from 'node:fs';

const severities = ['info', 'low', 'moderate', 'high', 'critical'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

try {
  const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const summary = report?.metadata?.vulnerabilities;
  const dependencies = report?.metadata?.dependencies;
  if (report?.auditReportVersion !== 2 || Object.hasOwn(report, 'error') ||
      !isRecord(report.vulnerabilities) || !isRecord(summary) ||
      !Number.isSafeInteger(dependencies?.dev) || dependencies.dev < 1 ||
      !Number.isSafeInteger(dependencies?.total) || dependencies.total < dependencies.dev) {
    throw new Error('Incomplete npm audit report or missing development dependencies');
  }

  const findings = Object.entries(report.vulnerabilities);
  if (findings.some(([name, item]) => !isRecord(item) || item.name !== name ||
      !severities.includes(item.severity) || !Array.isArray(item.nodes) || item.nodes.length === 0) ||
      summary.total !== findings.length ||
      severities.some(severity => summary[severity] !== findings.filter(([, item]) => item.severity === severity).length)) {
    throw new Error('Inconsistent npm audit findings');
  }

  if (summary.high || summary.critical) {
    throw new Error('Root audit reported high or critical vulnerabilities');
  }

  console.log(`Root npm audit passed for ${dependencies.total} dependencies (${summary.moderate} moderate)`);
} catch (error) {
  console.error(`Root npm audit evidence rejected: ${error.message}`);
  process.exitCode = 1;
}
