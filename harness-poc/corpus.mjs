import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { performance } from 'node:perf_hooks';
import { ledger } from './evidence.mjs';
import fixtures from './fixtures/refund.v1.json' with { type: 'json' };
import packageLock from './package-lock.json' with { type: 'json' };

const execute = promisify(execFile);
const runtime = process.argv[2];
const python = process.env.HARNESS_PYTHON ?? 'python';
if (!['typescript', 'python'].includes(runtime)) throw new Error('Expected typescript or python');
const nodeCommand = ['--no-warnings', 'harness-poc/run-node.mjs'];
const pyCommand = ['-B', 'harness-poc/python.py'];
const output = join('test-results', 'harness-poc', 'reports', runtime);
mkdirSync(output, { recursive: true, mode: 0o700 });

async function call(runId, name, ...params) {
  const start = performance.now();
  const exe = runtime === 'typescript' ? process.execPath : python;
  const command = runtime === 'typescript' ? nodeCommand : pyCommand;
  let stdout;
  let exit = 0;
  let processOutcome = 'EXITED';
  const invocation = execute(exe, [...command, name, '--run', runId, ...params], {
      encoding: 'utf8', timeout: 35000, maxBuffer: 262144, windowsHide: true,
  });
  const spawnedPid = invocation.child.pid ?? null;
  try {
    ({ stdout } = await invocation);
  } catch (error) {
    exit = Number.isInteger(error.code) ? error.code : null;
    stdout = error.stdout ?? '';
    processOutcome = error.killed ? 'TIMED_OUT' : Number.isInteger(error.code) ? 'EXITED' : 'PROCESS_UNAVAILABLE';
  }
  let snapshot;
  try {
    snapshot = JSON.parse(stdout);
  } catch {
    snapshot = null;
  }
  return { command: name, exit, processOutcome, spawnedPid, wallMs: Math.round(performance.now() - start), snapshot };
}

function response(request, kind) {
  const decision = kind === 'reject' ? 'reject' : 'approve';
  const fingerprint = kind === 'wrong-action' ? '0'.repeat(64) : request.actionFingerprint;
  const input = kind === 'changed-input' ? request.input.value + 1 : request.input.value;
  return ['--decision', decision, '--actor', kind === 'wrong-actor' ? 'other-local-user' : 'local-owner',
    '--request', request.requestId, '--fingerprint', fingerprint, '--input', String(input)];
}

async function runCase(caseId) {
  const spec = fixtures.scenarios[caseId];
  const runId = randomBytes(16).toString('hex');
  const calls = [];
  let crashLedger;
  const send = async (name, ...params) => {
    const result = await call(runId, name, ...params);
    calls.push(result);
    return result;
  };
  try {
    const started = await send('start', '--case', caseId, '--fixture');
    let final = started;
    if (started.snapshot?.pending) {
      if (spec.decision === 'missing') final = await send('resume');
      else {
        const args = response(started.snapshot.request, spec.decision);
        const resumed = await send('resume', ...args);
        if (resumed.exit === 86) {
          crashLedger = ledger(runtime, runId);
          final = await send('recover');
        } else if (resumed.exit === 0) final = resumed;
        if (spec.decision === 'replay') await send('resume', ...args);
      }
    }
    return { caseId, runId, runtime, calls, crashLedger: crashLedger ?? null, finalIndex: calls.indexOf(final) };
  } catch {
    return { caseId, runId, runtime, calls, crashLedger: null, finalIndex: -1 };
  }
}

const ids = process.argv[3] ? process.argv[3].split(',') : Object.keys(fixtures.scenarios);
if (ids.some(id => !Object.hasOwn(fixtures.scenarios, id))) throw new Error('Invalid case selection');
const cases = [];
for (let index = 0; index < ids.length; index += 2) {
  const batch = await Promise.all(ids.slice(index, index + 2).map(runCase));
  cases.push(...batch);
  for (const row of batch) {
    const final = row.calls[row.finalIndex]?.snapshot?.state;
    console.log(`${runtime} ${row.caseId} ${final?.status ?? 'INCOMPLETE'} ${final?.outcome ?? ''}`);
  }
}
const samples = [];
if (!process.argv[3]) {
  for (let repeat = 0; repeat < 3; repeat++) samples.push(await runCase('happy'));
}
let versionProbe;
let toolchainStatus = 'VERIFIED';
try {
  versionProbe = runtime === 'python' ? await execute(python, ['-c',
  'import sys,sqlite3; from importlib.metadata import version; print(sys.version.split()[0], version("langgraph"), version("langgraph-checkpoint-sqlite"), sqlite3.sqlite_version)'],
{ encoding: 'utf8', timeout: 15000, maxBuffer: 4096, windowsHide: true }) : null;
} catch {
  toolchainStatus = 'VERSION_PROBE_FAILED';
}
const installed = name => packageLock.packages['node_modules/' + name].version;
const [runtimeVersion, graph, checkpoint, sqlite] = versionProbe ? versionProbe.stdout.trim().split(/\s+/) : [
  process.versions.node, installed('@langchain/langgraph'), installed('@langchain/langgraph-checkpoint-sqlite'),
  process.versions.sqlite,
];
const report = { schemaVersion: 1, runtime, runtimeVersion, toolchainStatus, graph, checkpoint, sqlite, platform: process.platform,
  arch: process.arch, cases, samples };
writeFileSync(join(output, 'corpus-report.json'), JSON.stringify(report, null, 2) + '\n');
if (toolchainStatus !== 'VERIFIED' || cases.some(item => item.finalIndex < 0 || !item.calls[item.finalIndex]?.snapshot?.state)) process.exitCode = 1;
