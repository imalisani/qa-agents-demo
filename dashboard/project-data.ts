import { isDeepStrictEqual } from 'node:util';
import { dirname, posix } from 'node:path';
import { validate } from '../foundation/typescript/contracts.ts';
import { type Execution, type LabResult, type MemoryRun, type Performance, type Product, type Receipt, type Scope, type Workflow } from './model.ts';
import { array, check, count, digest, Input, label, metric, object, sameScope, type Doc } from './source.ts';

export const productSuites = ['unit', 'functional', 'integration', 'security', 'data', 'performance'] as const;
const catalogPattern = /\b(?:RF-T[0-9]{2}|MOB[0-9]{2}|JS-[SWN][0-9]{2})\b/;
const simulations = new Set(['RF-T26', 'RF-T27', 'RF-T28', 'RF-T29', 'RF-T30']);
function logical(value: unknown): string | null {
  return typeof value === 'string' ? value.match(catalogPattern)?.[0] ?? null : null;
}
const publicNotes = new Set([
  'Performance values describe the current runner and are not a production SLO.',
  'The external refund provider is simulated and deterministic.',
  'Authentication and authorization are outside the current demo scope.',
  'Trusted local operator; disposable runner for process cleanup.',
  'Trusted operator and disposable runner. Unsigned receipts.',
  'Trusted checkout and disposable CI host.',
  'Operator checkout and disposable CI runner are trusted.',
  'Bounded loopback workload on a disposable Linux runner.',
]);

function limitations(value: unknown): string[] {
  check(Array.isArray(value) && value.length <= 32);
  return [...new Set(value.map(note => publicNotes.has(String(note)) ? String(note) : 'Limitación adicional en la fuente'))];
}

function aggregate(asset: Doc) {
  const keys = ['total', 'passed', 'failed', 'skipped', 'flaky', 'blocked', 'notRun',
    'api', 'ui', 'accessibility', 'integration', 'security', 'data', 'unit'];
  const result = Object.fromEntries(keys.map(key => [key, count(asset[key])]));
  check(result.total === keys.slice(1, 7).reduce((n, key) => n + result[key], 0));
  check(result.total === keys.slice(7).reduce((n, key) => n + result[key], 0));
  return result;
}

export function product(input: Input, scope: Scope): { product: Product; executions: Execution[] } {
  const doc = input.json('evidence/qa-evidence.json');
  const run = object(doc.run);
  sameScope(run, scope);
  check(doc.schemaVersion === 2 && doc.commit === scope.commitSha && doc.runId === scope.runId && run.kind === 'actual');
  const gate = object(doc.qualityGate);
  const counts = aggregate(object(doc.tests));
  const gates = productSuites.map(suite => {
    const item = object(object(doc.gates)[suite]);
    return { suite, state: label(item.state), passed: item.passed === undefined ? null : count(item.passed),
      total: item.total === undefined ? null : count(item.total) };
  });
  if (gate.state === 'PASSED') {
    check(gate.complete === true && doc.status === 'passed' && counts.total > 0 && counts.passed === counts.total
      && gates.every(item => item.state === 'PASSED' && (item.total === null || item.total > 0)));
  }
  const executions: Execution[] = [];
  for (const name of ['functional', 'integration', 'security', 'data']) {
    if (!gates.some(row => row.suite === name && row.total !== null)) continue;
    const raw = input.json('evidence/raw/' + name + '.json');
    const meta = object(object(object(raw.config).metadata).qaEvidence);
    sameScope(object(meta.run), scope);
    check(meta.suite === name && object(meta.run).token === run.token);
    const walk = (suite: Doc) => {
      for (const spec of array(suite.specs ?? [])) {
        const identity = logical(spec.title);
        for (const test of array(spec.tests)) {
          const status = label(test.status);
          const runnerId = label(spec.id) + ':' + label(test.projectName || name);
          executions.push({
            id: input.source.key + ':' + name + ':' + runnerId, logicalId: identity,
            runner: 'Playwright', runnerId, platform: 'Entorno desconocido', state: status === 'expected' ? 'PASSED'
              : status === 'unexpected' ? 'FAILED' : status.toUpperCase(),
            classification: identity && simulations.has(identity) ? 'SIMULATED_PROVIDER' : 'REAL_EXECUTION',
            control: false, source: input.source.key, receipt: null,
          });
        }
      }
      for (const child of array(suite.suites ?? [])) walk(child);
    };
    for (const suite of array(raw.suites)) walk(suite);
  }
  const logicalIds = [...new Set(executions.flatMap(row => row.logicalId ? [row.logicalId] : []))].sort();
  return { product: { status: label(doc.status), gate: label(gate.state), complete: gate.complete === true,
    gates, counts, logicalIds, limitations: limitations(doc.limitations), source: input.source.key }, executions };
}

export function receipt(raw: Buffer, input: Input, scope: Scope, producerRun?: string): { doc: Doc; ref: Receipt } {
  const doc = object(JSON.parse(raw.toString('utf8')));
  const producer = object(doc.producer);
  check(doc.commitSha === scope.commitSha && doc.workingTreeDirty === false);
  if (producerRun === undefined) sameScope(doc, scope);
  else check(doc.runId === producerRun);
  check(validate('execution-receipt', raw.toString('utf8'), {
    runId: label(doc.runId),
    invocation: {
      id: label(doc.invocationId), attempt: count(doc.attempt), commit: scope.commitSha,
      workingTreeDirty: false, environmentRef: label(doc.environmentRef),
      producer: { id: label(producer.id), version: label(producer.version) },
      mode: label(doc.mode) as 'REAL_EXECUTION' | 'NOT_DISPATCHED' | 'SIMULATED_EXECUTION',
      dataClass: label(doc.dataClass) as 'SYNTHETIC' | 'OBSERVED' | 'NOT_APPLICABLE',
    }
  }).code === 'OK');
  const hashes = array(doc.artifacts).map(item => {
    check(typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/.test(item.sha256));
    return item.sha256;
  });
  return { doc, ref: { id: label(doc.receiptId), invocation: label(doc.invocationId), producerRun: label(doc.runId),
    environment: label(doc.environmentRef), version: count(doc.schemaVersion), attempt: count(doc.attempt), mode: label(doc.mode),
    dataClass: label(doc.dataClass), execution: label(doc.executionStatus),
    diagnostic: label(object(doc.resultSummary).validationCode), source: input.source.key, hashes, limitations: limitations(doc.limitations) } };
}
function linked(input: Input, folder: string, name: string, doc: Doc, id = name): Buffer {
  const item = array(doc.artifacts).find(ref => ref.id === id);
  check(item);
  const raw = input.read(posix.join(folder, name));
  check(raw.length === item.bytes && digest(raw) === item.sha256);
  return raw;
}

export function automation(input: Input, scope: Scope, kind: 'java' | 'javascript' | 'python'): {
  receipts: Receipt[]; executions: Execution[];
} {
  const receipts: Receipt[] = [];
  const executions: Execution[] = [];
  for (const path of input.select('receipt.json')) {
    const { doc, ref } = receipt(input.read(path), input, scope);
    receipts.push(ref);
    if (doc.executionStatus !== 'COMPLETED') continue;
    const folder = dirname(path).split('\\').join('/');
    const native = kind === 'java' ? input.json(posix.join(folder, 'cases.json'))
      : object(JSON.parse(linked(input, folder, 'results.json', doc).toString('utf8')));
    let rows: Doc[];
    let control = false;
    let runner = '';
    if (kind === 'java') {
      const declared = object(native.scope);
      sameScope(declared, scope);
      check(declared.invocation === doc.invocationId);
      check(array(doc.artifacts).some(item => typeof item.id === 'string' && /^TEST-[a-zA-Z.]+\.xml$/.test(item.id)));
      for (const item of array(doc.artifacts)) {
        if (typeof item.id === 'string' && /^TEST-[a-zA-Z.]+\.xml$/.test(item.id)) linked(input, folder, item.id, doc);
      }
      rows = array(native.cases);
    } else if (kind === 'javascript') {
      sameScope(object(native.scope), scope);
      check(object(native.scope).invocationId === doc.invocationId);
      const names = { cypress: 'Cypress', newman: 'Postman / Newman', webdriverio: 'WebdriverIO' };
      check(typeof native.runner === 'string' && Object.hasOwn(names, native.runner));
      runner = names[native.runner as keyof typeof names];
      check(native.suite === 'functional' || native.suite === 'negative');
      check(array(native.cases).some(row => row.classification === 'NEGATIVE_CONTROL') === (native.suite === 'negative'));
      rows = array(native.cases);
    } else {
      check(native.invocationId === doc.invocationId && ['python', 'android', 'android-control'].includes(String(native.profile)));
      runner = native.profile === 'python' ? 'Python / Pytest' : 'Appium / Android';
      control = native.profile === 'android-control';
      rows = Object.entries(object(native.cases)).map(([id, entry]) => ({ ...object(entry), runnerTestId: id }));
    }
    const summary = object(doc.resultSummary);
    check(summary.executedCases === rows.length && summary.passed === rows.filter(row =>
      String(row.result ?? row.status).toUpperCase() === 'PASSED').length);
    for (const row of rows) {
      const id = label(row.runnerTestId);
      const classification = kind === 'javascript' ? label(row.classification) : control ? 'NEGATIVE_CONTROL' : ref.mode;
      const caseControl = classification === 'NEGATIVE_CONTROL';
      executions.push({
        id: ref.id + ':' + id, logicalId: logical(row.logicalScenarioId), runnerId: id,
        runner: kind === 'java' ? (id.startsWith('RefundUiTest.') ? 'Selenium / JUnit' : 'REST Assured / JUnit') : runner,
        platform: input.source.platform ?? 'Entorno desconocido',
        state: label(String(row.result ?? row.status).toUpperCase()),
        classification, control: caseControl, source: input.source.key, receipt: ref.id,
      });
    }
  }
  check(receipts.length > 0);
  return { receipts, executions };
}

export function performance(input: Input, scope: Scope): { performance: Performance[]; receipts: Receipt[]; lab: LabResult[] } {
  const audit = input.json('audit.json');
  const receipts: Receipt[] = [];
  const rows = array(audit.trials).map(item => {
    const trial = object(item.scope);
    sameScope(trial, scope);
    const invocation = label(trial.invocationId);
    check(/^[a-f0-9]{32}$/.test(invocation));
    const { doc, ref } = receipt(input.read(invocation + '/receipt.json'), input, scope);
    check(ref.invocation === invocation
      && isDeepStrictEqual(item, object(JSON.parse(linked(input, invocation, 'report.json', doc).toString('utf8')))));
    receipts.push(ref);
    const metrics = object(item.metrics);
    const resources = object(item.resources);
    const tool = label(item.tool);
    check(['k6', 'jmeter', 'lighthouse'].includes(tool) && typeof item.negative === 'boolean');
    const web = tool === 'lighthouse';
    const workload = web ? null : object(item.workload);
    const version = web ? object(JSON.parse(linked(input, invocation, 'lighthouse.json', doc).toString('utf8'))).lighthouseVersion
      : String(object(item.versions)[tool]).match(/\d+\.\d+\.\d+/)?.[0];
    const errors = web ? null : Object.values(object(metrics.errors)).map(count).reduce((sum, n) => sum + n, 0);
    return { invocation, tool, version: label(version), negative: item.negative, result: label(item.verdict),
      requests: web ? null : count(metrics.measuredRequests), failures: errors,
      windowMs: web ? null : metric(metrics.durationMs), vus: workload ? count(workload.vus) : null,
      warmup: workload ? count(workload.warmupPerVu) : null,
      p50: web ? null : metric(metrics.p50Ms), p95: web ? null : metric(metrics.p95Ms), p99: web ? null : metric(metrics.p99Ms),
      lcp: web ? metric(metrics['largest-contentful-paint']) / 1000 : null,
      fcp: web ? metric(metrics['first-contentful-paint']) / 1000 : null,
      cls: web ? metric(metrics['cumulative-layout-shift']) / 1000 : null,
      tbt: web ? metric(metrics['total-blocking-time']) / 1000 : null,
      rssKiB: metric(resources.generatorPeakRssKiB),
      cpuMs: metric(resources.generatorUserMs) + metric(resources.generatorSystemMs), source: input.source.key };
  });
  check(rows.length > 0 && new Set(rows.map(item => item.invocation)).size === rows.length);
  const detected = audit.mutationsDetected;
  check(Array.isArray(detected));
  return { performance: rows, receipts, lab: [{ title: 'Auditoría de rendimiento', verdict: label(audit.verdict),
    passed: detected.length, total: null, detail: 'Mutaciones detectadas · el informe no declara un total separado',
    source: input.source.key }] };
}

export function harness(corpus: Input, audit: Doc, auditSource: string, scope: Scope): Workflow[] {
  check(audit.commit === scope.commitSha && audit.schemaVersion === 1);
  const workflows: Workflow[] = [];
  for (const validation of array(audit.results)) {
    const runtime = label(validation.runtime);
    check(['typescript', 'python'].includes(runtime) && validation.commit === scope.commitSha);
    const bytes = corpus.read('reports/' + runtime + '/corpus-report.json');
    check(validation.inputSha256 === digest(bytes));
    const doc = object(JSON.parse(bytes.toString('utf8')));
    check(doc.runtime === runtime && doc.schemaVersion === 1);
    const results = array(validation.cases);
    for (const item of array(doc.cases)) {
      const reviewed = results.find(row => row.runId === item.runId && row.caseId === item.caseId);
      check(reviewed);
      const call = array(item.calls)[count(item.finalIndex)];
      check(call);
      const snapshot = object(call.snapshot);
      const state = object(snapshot.state);
      check(state.runId === item.runId && snapshot.engine === 'LANGGRAPH' && snapshot.fixture === true);
      if (item.caseId === 'checkpoint_version' && state.schemaVersion !== 1) {
        workflows.push({ id: label(item.runId), runtime, caseId: 'checkpoint_version', status: 'INVALID_EVIDENCE',
          outcome: 'CHECKPOINT_VERSION', audit: label(reviewed.verdict), provider: 'SIMULATED',
          activeMs: null, retries: null, invocations: null, approvals: [], effects: null,
          trace: [], source: corpus.source.key, auditSource });
        continue;
      }
      check(state.schemaVersion === 1);
      const trace = array(state.trace).map(event => {
        check(event.runId === item.runId && event.correlationId === state.correlationId);
        return { id: label(event.eventId), parent: event.causationId === null ? null : label(event.causationId),
          role: label(event.agentRole), node: label(event.node), transition: label(event.transition),
          attempt: count(event.attempt), version: count(event.contractVersion),
          approval: event.approvalRef === null ? null : label(event.approvalRef),
          receipt: event.receiptRef === null ? null : label(event.receiptRef) };
      });
      workflows.push({ id: label(item.runId), runtime, caseId: label(item.caseId), status: label(state.status),
        outcome: label(state.outcome), audit: label(reviewed.verdict), provider: 'SIMULATED',
        activeMs: metric(state.activeMs), retries: count(state.retries), invocations: count(state.invocations),
        approvals: array(state.decisions).map(decision => label(decision.decision)),
        effects: item.crashLedger ? array(object(item.crashLedger).effects).length : null,
        trace, source: corpus.source.key, auditSource });
    }
  }
  return workflows;
}

export function advanced(input: Input, scope: Scope): { lab: LabResult[]; receipts: Receipt[] } {
  const audit = input.json('audit.json');
  sameScope(object(audit.scope), scope);
  const receipts = input.select('receipt.json').map(path => receipt(input.read(path), input, scope).ref);
  check(receipts.filter(ref => ref.execution === 'COMPLETED').length === audit.verifiedReceipts
    && receipts.filter(ref => ref.execution === 'DENIED').length === audit.denied);
  const mutations = audit.mutationsDetected;
  check(Array.isArray(mutations));
  const notes: Record<string, { title: string; detail: string }> = {
    'lab-advanced-contract': { title: 'Pact · contrato', detail: 'Proveedor real y rechazo del cambio de tipo' },
    'lab-advanced-integration': { title: 'Testcontainers · integración', detail: 'PostgreSQL real, persistencia, aislamiento y limpieza' },
    'lab-advanced-accessibility': { title: 'axe · accesibilidad', detail: 'Teclado, foco, contraste parcial y control sin nombre' },
    'lab-advanced-resilience': { title: 'Resiliencia · recuperación', detail: 'Caída de PostgreSQL real; 503 y 504 simulados' },
  };
  const lab: LabResult[] = receipts.filter(ref => ref.execution !== 'DENIED').map(ref => {
    const raw = input.select('receipt.json').find(path => path.split('/').includes(ref.invocation));
    check(raw);
    const doc = input.json(raw);
    const text = linked(input, posix.dirname(raw), 'observations.ndjson', doc).toString('utf8');
    const observations = text.trim().split(/\r?\n/).map(line => object(JSON.parse(line)));
    check(observations.length > 0 && observations.every(row => row.invocation === ref.invocation));
    const producer = label(object(doc.producer).id);
    check(Object.hasOwn(notes, producer));
    const summary = object(doc.resultSummary);
    return { ...notes[producer], verdict: ref.diagnostic, passed: count(summary.passed),
      total: count(summary.executedCases), source: input.source.key };
  });
  lab.push({ title: 'Lab QA · Advanced Quality', verdict: label(audit.verdict), passed: mutations.length,
    total: count(audit.mutationsAttempted), detail: 'Mutaciones detectadas / aplicadas', source: input.source.key });
  return { lab, receipts };
}

export function contextMemory(input: Input, scope: Scope): { memory: MemoryRun; receipt: Receipt; lab: LabResult } {
  const audits = input.select('audit.json');
  check(audits.length === 1);
  const path = audits[0];
  const directory = posix.dirname(path);
  const audit = input.json(path);
  const manifest = input.json(posix.join(directory, 'manifest.json'));
  sameScope(object(audit.scope), scope);
  sameScope(object(manifest.scope), scope);
  check(audit.schemaVersion === 1 && audit.verdict === 'PASS' && audit.provider === 'SIMULATED'
    && audit.receiptId === manifest.receiptId && Array.isArray(audit.notRun) && audit.notRun.length === 0);
  const receiptId = label(manifest.receiptId);
  const artifactId = label(manifest.artifactId);
  check(/^[a-f0-9-]{36}$/.test(receiptId) && /^[a-f0-9-]{36}$/.test(artifactId));
  const { doc, ref } = receipt(input.read(posix.join(directory, receiptId + '.receipt.json')), input, scope);
  const original = object(JSON.parse(linked(input, directory, artifactId + '.data', doc, artifactId).toString('utf8')));
  sameScope(object(original.scope), scope);
  const context = object(manifest.scope);
  const environment = input.source.platform === 'Windows' ? 'context-memory-win32' : 'context-memory-linux';
  check(isDeepStrictEqual(audit.scope, manifest.scope) && isDeepStrictEqual(original.scope, manifest.scope)
    && ref.invocation === context.invocationId && ref.environment === environment && context.environmentRef === environment);
  const summary = object(doc.resultSummary);
  const metricsSource = object(audit.metrics);
  const fields = ['projected','rejectedProjections','currentSources','expiredSources','contaminated','deletions','cases','mutations'] as const;
  const metrics = Object.fromEntries(fields.map(field => [field, count(metricsSource[field])])) as MemoryRun['metrics'];
  check(Array.isArray(audit.mutationsDetected) && metrics.mutations === audit.mutationsDetected.length
    && original.provider === 'SIMULATED' && ref.execution === 'COMPLETED' && ref.diagnostic === 'OK'
    && metrics.cases > 0 && summary.passed === metrics.cases && audit.executed === metrics.cases);
  const platform = input.source.platform ?? 'Entorno desconocido';
  return { memory: { platform, source: input.source.key, receipt: ref.id, metrics }, receipt: ref,
    lab: { title: 'Context Memory · ' + platform, verdict: 'PASS', passed: metrics.cases, total: metrics.cases,
      detail: 'Casos de política, retención y reinicio verificados', source: input.source.key } };
}
