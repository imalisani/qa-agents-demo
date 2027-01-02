import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSnapshot, type Snapshot } from './model.ts';
import { advanced, automation, contextMemory, harness, performance, product, receipt } from './project-data.ts';
import { array, check, count, Input, label, loadManifest, loadScope, object, sameScope } from './source.ts';

export function project(base: string, manifestPath: string): Snapshot {
  const scope = loadScope();
  const manifest = loadManifest(manifestPath);
  const view: Snapshot = { schemaVersion: 1, scope, sources: [], product: null,
    receipts: [], executions: [], performance: [], workflows: [], memory: [], lab: [] };
  const open = (key: string, title: string, platform: string | null = null) => {
    const input = new Input(base, key, title, platform, scope, manifest);
    view.sources.push(input.source);
    return input;
  };

  const pack = open('qa-evidence', 'Evidence Pack v2');
  const productData = pack.with(() => product(pack, scope));
  if (productData) {
    view.product = productData.product;
    view.executions.push(...productData.executions);
  }

  for (const os of ['ubuntu-24.04', 'windows-latest']) {
    const platform = os === 'ubuntu-24.04' ? 'Ubuntu' : 'Windows';
    const foundation = open('lab-foundation-' + os, 'Foundation · ' + platform, platform);
    const checked = foundation.with(() => {
      const source = foundation.json(foundation.select('conformance-report.json')[0]);
      check(source.commit === scope.commitSha && source.workingTreeDirty === false && source.version === 1);
      check(Array.isArray(source.receiptIds));
      const receipts = foundation.select('*.receipt.json').flatMap(path => {
        const raw = foundation.read(path);
        const id = object(JSON.parse(raw.toString('utf8'))).receiptId;
        return (source.receiptIds as unknown[]).includes(id)
          ? [receipt(raw, foundation, scope, label(source.runId)).ref] : [];
      });
      check(Array.isArray(source.receiptIds) && source.receiptIds.length > 0
        && source.receiptIds.every(id => receipts.some(item => item.id === id)));
      const lab = array(source.results).map(item => ({
        title: 'Foundation · ' + label(item.language) + ' · ' + platform, verdict: label(source.verdict),
        passed: count(item.passed), total: count(item.planned), detail: 'Casos de conformidad',
        source: foundation.source.key,
      }));
      return { lab, receipts };
    });
    if (checked) {
      view.lab.push(...checked.lab);
      view.receipts.push(...checked.receipts);
    }
    const memory = open('lab-context-memory-' + os, 'Context Memory · ' + platform, platform);
    const memoryData = memory.with(() => contextMemory(memory, scope));
    if (memoryData) {
      view.memory?.push(memoryData.memory);
      view.lab.push(memoryData.lab);
      view.receipts.push(memoryData.receipt);
    }
    for (const [prefix, title, kind] of [
      ['java-automation', 'Java Automation', 'java'],
      ['lab-javascript', 'JavaScript Automation', 'javascript'],
      ['lab-python', 'Python Automation', 'python'],
    ] as const) {
      const input = open(prefix + '-' + os, title + ' · ' + platform, platform);
      const data = input.with(() => automation(input, scope, kind));
      if (data) {
        view.receipts.push(...data.receipts);
        view.executions.push(...data.executions);
      }
    }
  }
  const android = open('lab-android-ubuntu', 'Appium · Android', 'Ubuntu');
  const mobile = android.with(() => automation(android, scope, 'python'));
  if (mobile) {
    view.receipts.push(...mobile.receipts);
    view.executions.push(...mobile.executions);
  }

  const perf = open('lab-performance', 'Performance Engineering', 'Ubuntu');
  const runs = perf.with(() => performance(perf, scope));
  if (runs) {
    view.performance = runs.performance;
    view.receipts.push(...runs.receipts);
    view.lab.push(...runs.lab);
  }

  const independent = open('lab-qa', 'Lab Quality Assurance', 'Ubuntu');
  const health = independent.with(() => {
    const data = independent.json(independent.select('audit-report.json')[0]);
    sameScope(object(data.scope), scope);
    const counts = object(object(data.metrics).evidence);
    const golden = independent.json(independent.select('golden-report.json')[0]);
    check(golden.goldenSha256 === data.goldenSha256);
    return { title: 'Auditoría independiente · Foundation', verdict: label(data.verdict),
      passed: count(counts.valid), total: count(counts.expected), detail: 'Evidencias válidas / previstas',
      source: independent.source.key };
  });
  if (health) view.lab.push(health);

  const contracts = open('lab-advanced-quality', 'Advanced Quality Engineering', 'Ubuntu');
  const advancedData = contracts.with(() => advanced(contracts, scope));
  if (advancedData) {
    view.lab.push(...advancedData.lab);
    view.receipts.push(...advancedData.receipts);
  }

  const policy = open('root-npm-audit', 'Seguridad de dependencias raíz', 'Ubuntu');
  const security = policy.with(() => {
    const report = policy.json('npm-audit-root.json');
    check(report.auditReportVersion === 2 && !report.error);
    const metadata = object(report.metadata);
    const vulnerabilities = object(metadata.vulnerabilities);
    const moderate = count(vulnerabilities.moderate);
    const high = count(vulnerabilities.high);
    const critical = count(vulnerabilities.critical);
    return { title: 'Seguridad · npm raíz', verdict: high + critical === 0 ? 'PASSED' : 'FAILED',
      passed: null, total: count(object(metadata.dependencies).total),
      detail: `${moderate} moderados · ${high} altos · ${critical} críticos`, source: policy.source.key };
  });
  if (security) view.lab.push(security);

  const harnessAudit = open('lab-harness-audit-ubuntu-24.04', 'Auditoría independiente · LangGraph', 'Ubuntu');
  const audit = harnessAudit.with(() => {
    const result = harnessAudit.json('harness-audit.json');
    check(result.schemaVersion === 1 && result.commit === scope.commitSha);
    return result;
  });
  const corpus = open('harness-poc-ubuntu-24.04', 'LangGraph · evidencia de workflow', 'Ubuntu');
  if (audit) {
    const workflows = corpus.with(() => harness(corpus, audit, harnessAudit.source.key, scope));
    if (workflows) view.workflows = workflows;
  } else if (corpus.source.state === 'PASSED') {
    corpus.source.state = 'PARTIAL';
  }

  check(new Set(view.executions.map(row => row.id)).size === view.executions.length
    && new Set(view.receipts.map(row => row.id)).size === view.receipts.length);
  return readSnapshot(view);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, manifest, output] = process.argv.slice(2);
  check(input && manifest && output && process.argv.length === 5);
  const data = project(input, manifest);
  mkdirSync(output, { recursive: true });
  writeFileSync(resolve(output, 'snapshot.json'), JSON.stringify(data) + '\n');
  console.log('Projection:', data.sources.map(source => source.key + '=' + source.state).join(' '));
  if (process.env.DASHBOARD_STRICT === '1' && data.sources.some(source => source.state !== 'PASSED')) process.exitCode = 1;
}
