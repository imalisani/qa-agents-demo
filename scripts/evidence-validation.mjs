import { reportRunId } from './evidence-run.mjs';

const playwrightSuites = ['functional', 'integration', 'security', 'data'];
const suites = ['unit', ...playwrightSuites, 'performance'];
const runKeys = ['commit', 'workflowRunId', 'attempt', 'workingTreeDirty', 'token', 'startedAt', 'kind'];
const coverageMinimum = 90;
const thresholdRules = {
  http_req_duration: ['p(95)<500', value => value < 500],
  http_req_failed: ['rate<0.01', value => value < 0.01],
  checks: ['rate>0.99', value => value > 0.99],
};

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const number = value => Number.isFinite(value) && value >= 0;
const rate = value => number(value) && value <= 1;
const time = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const has = (value, key) => Object.hasOwn(value, key);

function validate(condition, reason) {
  if (!condition) throw new Error(reason);
}

function json(text) {
  validate(typeof text === 'string' && text.trim().length > 0, 'EMPTY_OR_MISSING_FILE');
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('MALFORMED_JSON');
  }
  validate(record(value), 'UNEXPECTED_STRUCTURE');
  return value;
}

function verifyRun(run, scope, now) {
  validate(record(run) && Object.keys(run).length === runKeys.length && runKeys.every(key => has(run, key)) &&
    run.kind === 'actual' && typeof run.commit === 'string' && /^[a-f0-9]{40}$/.test(run.commit) &&
    typeof run.token === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run.token) &&
    time(run.startedAt) && time(now) && Date.parse(run.startedAt) <= Date.parse(now), 'INVALID_RUN');
  validate(['commit', 'workflowRunId', 'attempt', 'workingTreeDirty'].every(key => run[key] === scope[key]), 'RUN_SCOPE_MISMATCH');
}

function verifySource(metadata, suite, run, observedAt) {
  validate(record(metadata) && metadata.suite === suite && record(metadata.run) &&
    Object.keys(run).every(key => has(metadata.run, key) && metadata.run[key] === run[key]), 'SOURCE_RUN_MISMATCH');
  if (observedAt !== undefined) {
    validate(time(observedAt) && Date.parse(observedAt) >= Date.parse(run.startedAt), 'STALE_SOURCE');
  }
}

function result(state, reason, detail = {}) {
  return { ...detail, state, status: state === 'PASSED' ? 'passed' : 'failed', ...(reason ? { reason } : {}) };
}

function categoryFor(spec, suite) {
  if (suite !== 'functional') return suite;
  const file = spec.file.replaceAll('\\', '/').toLowerCase();
  if (file.startsWith('a11y/')) return 'accessibility';
  if (file.startsWith('api/') || file.endsWith('duplicate-refund.spec.ts') ||
    (file.endsWith('partial-refund.spec.ts') && spec.title.toLowerCase().includes('rf-t03'))) return 'api';
  return 'ui';
}

function readOutcome(test) {
  const outcomes = ['expected', 'unexpected', 'skipped', 'flaky'];
  const states = ['passed', 'failed', 'timedOut', 'skipped', 'interrupted'];
  validate(record(test) && outcomes.includes(test.status) && states.includes(test.expectedStatus) &&
    typeof test.projectId === 'string' && Array.isArray(test.results) && Array.isArray(test.annotations), 'UNKNOWN_TEST_STATUS');
  validate(test.results.every((attempt, index) => record(attempt) && states.includes(attempt.status) &&
    attempt.retry === index), 'INVALID_TEST_ATTEMPTS');
  const attempts = test.results.map(attempt => attempt.status);
  const ran = attempts.filter(state => state !== 'skipped' && state !== 'interrupted');
  const matches = ran.some(state => state === test.expectedStatus);
  const diverges = ran.some(state => state !== test.expectedStatus);
  const expectedSkip = test.expectedStatus === 'skipped' && attempts.includes('skipped');
  const outcome = !ran.length ? 'skipped' :
    !diverges ? 'expected' : matches || expectedSkip ? 'flaky' : 'unexpected';
  validate(outcome === test.status, 'INCONSISTENT_TEST_OUTCOME');

  if (attempts.includes('interrupted')) return { state: 'BLOCKED' };
  if (outcome === 'flaky') return { state: 'FLAKY' };
  if (outcome === 'skipped') {
    const authorized = test.annotations.find(item => item?.type === 'qa-evidence-skip');
    const reason = typeof authorized?.description === 'string' ? authorized.description.trim() : '';
    return { state: expectedSkip ? 'SKIPPED' : 'NOT_RUN', ...(expectedSkip && reason ? { omission: reason } : {}) };
  }
  if (attempts.length === 1 && attempts[0] === 'passed' && test.expectedStatus === 'passed') return { state: 'PASSED' };
  if (attempts.every(state => state === 'passed') && test.expectedStatus === 'passed') {
    throw new Error('INCONSISTENT_TEST_ATTEMPTS');
  }
  return { state: 'FAILED' };
}

function* collectSpecs(list) {
  validate(Array.isArray(list), 'INVALID_SUITE_TREE');
  for (const suite of list) {
    validate(record(suite) && Array.isArray(suite.specs ?? []), 'INVALID_SUITE_TREE');
    yield* suite.specs ?? [];
    if (has(suite, 'suites')) yield* collectSpecs(suite.suites);
  }
}

function readPlaywright(text, name, run, now) {
  const report = json(text);
  validate(record(report.config) && record(report.stats) && Array.isArray(report.errors) &&
    Array.isArray(report.config.projects) && time(report.stats.startTime), 'INVALID_PLAYWRIGHT_REPORT');
  verifySource(report.config.metadata?.qaEvidence, name, run, report.stats.startTime);
  validate(Date.parse(report.stats.startTime) <= Date.parse(now), 'INVALID_PLAYWRIGHT_TIMESTAMP');
  const stats = { expected: 0, unexpected: 0, skipped: 0, flaky: 0 };
  const projects = new Map();
  for (const project of report.config.projects) {
    validate(record(project) && typeof project.id === 'string' && !projects.has(project.id) &&
      count(project.repeatEach) && project.repeatEach > 0, 'INVALID_PLAYWRIGHT_PROJECT');
    projects.set(project.id, project.repeatEach);
  }

  const cases = [];
  const identities = new Set();
  const locations = new Map();
  for (const spec of collectSpecs(report.suites)) {
    validate(record(spec) && typeof spec.id === 'string' && spec.id.length > 0 &&
      typeof spec.title === 'string' && typeof spec.file === 'string' && spec.file.length > 0 &&
      count(spec.line) && count(spec.column) && Array.isArray(spec.tests) && spec.tests.length > 0, 'INVALID_PLAYWRIGHT_SPEC');
    const specId = spec.id;
    validate(!identities.has(specId), 'DUPLICATE_PLAYWRIGHT_SPEC');
    identities.add(specId);
    for (const test of spec.tests) {
      const outcome = readOutcome(test);
      const project = test.projectId;
      const location = JSON.stringify([spec.file.replaceAll('\\', '/'), spec.line, spec.column, spec.title, project]);
      const repeats = (locations.get(location) ?? 0) + 1;
      validate(projects.has(project) && repeats <= projects.get(project), 'DUPLICATE_OR_UNKNOWN_PROJECT_TEST');
      locations.set(location, repeats);
      stats[test.status]++;
      cases.push({ ...outcome, category: categoryFor(spec, name), specId, project });
    }
  }
  validate(Object.entries(stats).every(([key, value]) => report.stats[key] === value), 'INCONSISTENT_PLAYWRIGHT_COUNTS');

  const omissions = cases.filter(test => test.state === 'SKIPPED').map(test => ({
    specId: test.specId, project: test.project, authorized: Boolean(test.omission), reason: test.omission ?? null,
  }));
  const details = { cases, omissions };
  if (report.errors.length) return result('BLOCKED', 'GLOBAL_PLAYWRIGHT_ERRORS', { ...details, globalErrors: report.errors.length });
  if (!cases.length) return result('INVALID_EVIDENCE', 'EMPTY_PLAYWRIGHT_SUITE');
  for (const state of ['FAILED', 'FLAKY', 'BLOCKED', 'NOT_RUN', 'SKIPPED']) {
    if (cases.some(test => test.state === state)) return result(state, 'PLAYWRIGHT_NONPASSING_CASES', details);
  }
  return result('PASSED', null, details);
}

function unitCount(text, field) {
  const entries = [...text.matchAll(new RegExp('^[\\t ]*[ℹ#][\\t ]+' + field + '[\\t ]+(\\d+)[\\t ]*\\r?$', 'gm'))];
  validate(entries.length === 1 && count(Number(entries[0][1])), 'INVALID_UNIT_COUNTS');
  return Number(entries[0][1]);
}

function readUnit(files, run, hash) {
  const stdout = files['unit-tests.txt'];
  validate(typeof stdout === 'string' && stdout.trim().length > 0, 'EMPTY_OR_MISSING_FILE');
  const receipt = json(files['unit-tests.json']);
  verifySource(receipt.qaEvidence, 'unit', run);
  validate(typeof receipt.stdoutSha256 === 'string' && hash(stdout) === receipt.stdoutSha256 &&
    count(receipt.exitCode), 'INVALID_UNIT_RECEIPT');

  const total = unitCount(stdout, 'tests');
  const fields = ['pass', 'fail', 'cancelled', 'skipped', 'todo'];
  const values = fields.map(field => unitCount(stdout, field));
  const [passed, failed, cancelled, skipped, todo] = values;
  validate(total > 0 && total === values.reduce((sum, value) => sum + value, 0), 'INCONSISTENT_UNIT_COUNTS');
  const matches = [...stdout.matchAll(/all files[ \t]*\|[ \t]*[\d.]+[ \t]*\|[ \t]*([\d.]+)[ \t]*\|/gi)];
  const branches = matches.length === 1 ? Number(matches[0][1]) : null;
  validate(branches !== null && number(branches) && branches <= 100, 'INVALID_BRANCH_COVERAGE');
  const totals = { total, passed, failed, blocked: cancelled, skipped: skipped + todo };
  const detail = { totals, branches, exitCode: receipt.exitCode };
  if (failed) return result('FAILED', 'UNIT_ASSERTIONS_FAILED', detail);
  if (cancelled) return result('BLOCKED', 'UNIT_CASES_CANCELLED', detail);
  if (branches < coverageMinimum) return result('FAILED', 'BRANCH_COVERAGE_BELOW_MINIMUM', detail);
  if (receipt.exitCode !== 0) return result('BLOCKED', 'UNIT_PROCESS_FAILED', detail);
  if (totals.skipped) return result('SKIPPED', 'UNIT_CASES_OMITTED', detail);
  return result('PASSED', null, detail);
}

function readPerformance(text, run, now, expectedProfile) {
  const report = json(text);
  verifySource(report.qaEvidence, 'performance', run, report.generatedAt);
  validate(time(report.generatedAt) && Date.parse(report.generatedAt) <= Date.parse(now), 'INVALID_PERFORMANCE_TIMESTAMP');
  validate(['smoke', 'baseline', 'load'].includes(report.profile) && record(report.metrics), 'UNKNOWN_PERFORMANCE_PROFILE');
  validate(!expectedProfile || report.profile === expectedProfile, 'UNEXPECTED_PERFORMANCE_PROFILE');
  const metrics = report.metrics;
  const values = {
    http_req_duration: metrics.http_req_duration?.values?.['p(95)'],
    http_req_failed: metrics.http_req_failed?.values?.rate,
    checks: metrics.checks?.values?.rate,
  };
  const requests = metrics.http_reqs?.values?.count;
  const throughputRps = metrics.http_reqs?.values?.rate;
  validate(number(values.http_req_duration) && rate(values.http_req_failed) && rate(values.checks) &&
    count(requests) && requests > 0 && number(throughputRps) && throughputRps > 0, 'INVALID_PERFORMANCE_METRICS');
  const http = metrics.http_req_failed.values;
  const checks = metrics.checks.values;
  validate([http.passes, http.fails, checks.passes, checks.fails].every(count) &&
    http.passes + http.fails === requests && checks.passes + checks.fails > 0 &&
    Math.abs(http.passes / requests - http.rate) <= 1e-12 &&
    Math.abs(checks.passes / (checks.passes + checks.fails) - checks.rate) <= 1e-12, 'INCONSISTENT_PERFORMANCE_COUNTS');

  let passed = true;
  for (const [metric, [name, meetsThreshold]] of Object.entries(thresholdRules)) {
    const threshold = metrics[metric]?.thresholds?.[name];
    validate(record(threshold) && typeof threshold.ok === 'boolean', 'MISSING_PERFORMANCE_THRESHOLD');
    validate(threshold.ok === meetsThreshold(values[metric]), 'INCONSISTENT_PERFORMANCE_THRESHOLD');
    passed &&= threshold.ok;
  }
  const performance = {
    profile: report.profile, p95Ms: values.http_req_duration, errorRate: values.http_req_failed,
    throughputRps, requests, checksRate: values.checks,
  };
  return passed ? result('PASSED', null, { performance }) :
    result('FAILED', 'PERFORMANCE_THRESHOLD_FAILED', { performance });
}

function totalsFor(cases) {
  return {
    total: cases.length,
    passed: cases.filter(test => test.state === 'PASSED').length,
    failed: cases.filter(test => test.state === 'FAILED').length,
    skipped: cases.filter(test => test.state === 'SKIPPED').length,
    flaky: cases.filter(test => test.state === 'FLAKY').length,
    blocked: cases.filter(test => test.state === 'BLOCKED').length,
    notRun: cases.filter(test => test.state === 'NOT_RUN').length,
  };
}

export function aggregateEvidence({ files, scope, required, now, hash, expectedProfile }) {
  let run = null;
  const issues = [];
  try {
    const candidate = json(files['run.json']);
    verifyRun(candidate, scope, now);
    run = candidate;
  } catch (error) {
    issues.push(error.message);
  }
  if (required.some(name => !suites.includes(name))) issues.push('UNKNOWN_REQUIRED_SUITE');

  const gates = {};
  const testCounts = {
    ...totalsFor([]), api: 0, ui: 0, accessibility: 0, data: 0, integration: 0, security: 0, unit: 0,
  };
  const seenPlaywright = new Set();
  let branches = null;
  let performance = {
    profile: null, p95Ms: null, errorRate: null, throughputRps: null, requests: null, checksRate: null,
    guardrail: 'p95 < 500 ms; HTTP failure rate < 1%; checks > 99%',
    guardrailType: 'demo/CI guardrail, not a product SLO',
  };
  const missingRequiredEvidence = [];

  for (const suite of suites) {
    const primary = suite === 'performance' ? 'k6-summary.json' : suite === 'unit' ? 'unit-tests.txt' : suite + '.json';
    const present = has(files, primary) || (suite === 'unit' && has(files, 'unit-tests.json'));
    if (!present) {
      if (required.includes(suite)) missingRequiredEvidence.push(suite);
      gates[suite] = result('NOT_RUN', 'MISSING_SOURCE');
      continue;
    }
    if (!run) {
      gates[suite] = result('INVALID_EVIDENCE', 'UNVERIFIED_RUN');
      continue;
    }
    try {
      const check = suite === 'unit' ? readUnit(files, run, hash) :
        suite === 'performance' ? readPerformance(files[primary], run, now, expectedProfile) :
          readPlaywright(files[primary], suite, run, now);
      const { cases = [], totals, branches: coverage, performance: metrics, ...gate } = check;
      const ids = new Set(cases.map(test => JSON.stringify([test.specId, test.project])));
      validate([...ids].every(id => !seenPlaywright.has(id)), 'DUPLICATE_CROSS_SUITE_TEST');
      for (const id of ids) seenPlaywright.add(id);
      if (coverage !== undefined) branches = coverage;
      if (metrics) performance = { ...performance, ...metrics };
      if (cases.length || totals) {
        const counts = totals ?? totalsFor(cases);
        for (const [key, value] of Object.entries(counts)) testCounts[key] += value;
        if (totals) testCounts.unit += totals.total;
        for (const test of cases) testCounts[test.category]++;
        Object.assign(gate, counts, { tests: counts.total });
      }
      gates[suite] = gate;
    } catch (error) {
      gates[suite] = result('INVALID_EVIDENCE', error.message);
    }
  }

  const unacceptable = suites.filter(suite => {
    const gate = gates[suite];
    if (gate.state === 'PASSED') return false;
    if (required.includes(suite)) return true;
    if (gate.state === 'NOT_RUN' && gate.reason === 'MISSING_SOURCE') return false;
    return gate.state !== 'SKIPPED' || !gate.omissions?.length || !gate.omissions.every(item => item.authorized);
  });
  const allPassed = suites.every(suite => gates[suite].state === 'PASSED');
  const anyPassed = suites.some(suite => gates[suite].state === 'PASSED');
  const state = issues.length ? 'INVALID_EVIDENCE' :
    ['INVALID_EVIDENCE', 'FAILED', 'FLAKY', 'BLOCKED', 'SKIPPED', 'NOT_RUN']
      .find(candidate => unacceptable.some(suite => gates[suite].state === candidate)) ??
    (allPassed ? 'PASSED' : 'NOT_RUN');
  const status = allPassed && !issues.length ? 'passed' :
    !issues.length && !unacceptable.length && anyPassed ? 'partial' : 'failed';

  return {
    schemaVersion: 2,
    status,
    commit: scope.commit,
    runId: reportRunId(run),
    generatedAt: now,
    source: 'current unit, Playwright, PostgreSQL, and k6 execution outputs',
    run,
    tests: testCounts,
    coverage: { branches, gateMinimum: coverageMinimum },
    performance,
    gates,
    qualityGate: { state, complete: status === 'passed', blockingSuites: unacceptable, issues },
    missingRequiredEvidence,
    limitations: [
      'Performance values describe the current runner and are not a production SLO.',
      'The external refund provider is simulated and deterministic.',
      'Authentication and authorization are outside the current demo scope.',
    ],
  };
}
