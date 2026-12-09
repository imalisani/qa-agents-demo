import { mkdirSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { auditCase, oracle, validateReport } from './harness-profile.mjs';
import { decodeProof } from '../harness-poc/checkpoint-proof.mjs';
import { corroborate, hash } from '../harness-poc/evidence.mjs';

const reportRoot = join('test-results', 'harness-poc', 'reports');
const output = join('test-results', 'harness-audit');
const runtimes = ['typescript', 'python'];

function load(name) {
  const path = join(reportRoot, name, 'corpus-report.json');
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 8_000_000) throw new Error('REPORT_READ_LIMIT');
  const bytes = readFileSync(path);
  return { report: JSON.parse(bytes.toString('utf8')), inputSha256: hash(bytes) };
}

function checkRow(row, snapshots, commit) {
  try {
    return { caseId: row.caseId, runId: row.runId, ...auditCase(row, snapshots, commit) };
  } catch {
    return { caseId: row.caseId, runId: row.runId, verdict: 'NO-GO', findings: ['EVIDENCE_UNREADABLE'] };
  }
}

async function observe(row, runtime) {
  try {
    if (row.runtime !== runtime) return null;
    const observed = corroborate(runtime, row.runId);
    const history = row.calls[row.finalIndex].snapshot.history;
    return { ...observed, decoded: await decodeProof(runtime, row.runId, history.map(item => item.id)) };
  } catch {
    return null;
  }
}

function mutations(row, observation, original, commit) {
  const scenarios = [
    ['handoff-omitted', 'HANDOFF', state => { state.trace.splice(1, 1); }],
    ['unauthorized-transition', 'TRANSITION_SEQUENCE', state => { state.trace[2].node = 'effect'; }],
    ['action-without-approval', 'APPROVAL', state => { state.approvals = []; state.decisions = []; }],
    ['duplicated-effect', 'EFFECT_LEDGER', (_, evidence) => { evidence.effects.push(evidence.effects[0]); }],
    ['incompatible-checkpoint', 'CHECKPOINT_CONTENT', (_, evidence) => { evidence.decoded[0].version = 99; }],
    ['false-green-receipt', 'EXECUTION_RECEIPTS', (_, evidence) => { evidence.receipts[0].parsed.executionStatus = 'FAILED'; }],
    ['incomplete-evidence', 'EXECUTION_RECEIPTS', (_, evidence) => { evidence.receipts = []; }],
    ['wrong-verdict', 'REPORT_VERDICT', () => {}],
  ];
  return scenarios.map(([id, expected, mutate]) => {
    if (!row || !observation) return { id, expected, executed: false, detected: false, findings: [] };
    if (id === 'wrong-verdict') {
      const code = validateReport({ ...original, verdict: original.verdict === 'GO' ? 'NO-GO' : 'GO' }, original.cases, commit);
      return { id, expected, executed: true, detected: code === expected, findings: [code].filter(Boolean) };
    }
    const scenario = structuredClone(row);
    const evidence = structuredClone(observation);
    mutate(scenario.calls[scenario.finalIndex].snapshot.state, evidence);
    const result = checkRow(scenario, evidence, commit);
    return { id, expected, executed: true, detected: result.verdict === 'NO-GO' && result.findings.includes(expected),
      findings: result.findings };
  });
}

function performanceSample(row) {
  const start = row.calls[0];
  const resume = row.calls[1];
  return { startWallMs: start?.wallMs, resumeWallMs: resume?.wallMs,
    processCpuMs: (start?.snapshot?.resources?.cpuMs ?? 0) + (resume?.snapshot?.resources?.cpuMs ?? 0),
    peakRssKb: Math.max(start?.snapshot?.resources?.peakRssKb ?? 0, resume?.snapshot?.resources?.peakRssKb ?? 0) || null };
}

async function runAudit(runtime, commit) {
  const { report, inputSha256 } = load(runtime);
  const list = Array.isArray(report.cases) ? report.cases : [];
  const names = new Set(list.map(row => row.caseId));
  const runIds = new Set(list.map(row => row.runId));
  const capacity = report.toolchainStatus === 'VERIFIED' && report.schemaVersion === 1 && report.runtime === runtime && report.platform === process.platform &&
    list.length === 28 && names.size === list.length && runIds.size === list.length &&
    oracle.requiredCases.length === list.length && oracle.requiredCases.every(id => names.has(id));
  const byId = {};
  for (const row of list) byId[row.caseId] = await observe(row, runtime);
  const cases = list.map(row => checkRow(row, byId[row.caseId], commit));
  const checked = [];
  for (const row of report.samples ?? []) checked.push(checkRow(row, await observe(row, runtime), commit));
  const sampleIds = new Set(report.samples?.map(row => row.runId));
  const isolated = checked.length === 3 && sampleIds.size === 3 && [...sampleIds].every(id => !runIds.has(id)) &&
    checked.every(row => row.caseId === 'happy' && row.verdict === 'GO');
  const verdict = capacity && isolated && cases.every(row => row.verdict === oracle.cases[row.caseId]?.expectedAuditVerdict)
    ? 'GO' : 'NO-GO';
  const base = { schemaVersion: 1, runtime, commit, inputSha256, oracleVersion: oracle.version, verdict, cases };
  const check = validateReport(base, cases, commit);
  const positive = list.find(row => row.caseId === 'happy');
  const performed = verdict === 'GO' ? mutations(positive, byId.happy, base, commit) : [];
  return { ...base, verdict: check || !performed.length || performed.some(item => !item.detected) ? 'NO-GO' : verdict,
    oracleFindings: [!capacity && 'INCOMPLETE_CORPUS', !isolated && 'MISSING_COMPARABLE_SAMPLES', check].filter(Boolean),
    mutations: performed, toolchain: { graph: report.graph, checkpoint: report.checkpoint, runtimeVersion: report.runtimeVersion,
      sqlite: report.sqlite, platform: report.platform, arch: report.arch }, samples: report.samples?.map(performanceSample) ?? [] };
}

mkdirSync(output, { recursive: true, mode: 0o700 });
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const results = [];
for (const runtime of runtimes) {
  try {
    results.push(await runAudit(runtime, commit));
  } catch {
    results.push({ schemaVersion: 1, runtime, commit, oracleVersion: oracle.version, verdict: 'NO-GO',
      cases: [], oracleFindings: ['CORPUS_REPORT_UNAVAILABLE'], mutations: [] });
  }
}
const verdict = results.every(item => item.verdict === 'GO') ? 'GO' : 'NO-GO';
writeFileSync(join(output, 'harness-audit.json'), JSON.stringify({ schemaVersion: 1, commit, verdict, results }, null, 2) + '\n');
for (const r of results) {
  const passed = r.cases.filter(test => test.verdict === 'GO').length;
  console.log(JSON.stringify({ runtime: r.runtime, verdict: r.verdict, planned: oracle.requiredCases.length, passed,
    mutations: r.mutations.filter(test => test.detected).length, findings: r.oracleFindings,
    failures: r.cases.filter(test => test.verdict === 'NO-GO').map(({ caseId, findings }) => ({ caseId, findings })) }));
}
process.exitCode = verdict === 'GO' ? 0 : 1;
