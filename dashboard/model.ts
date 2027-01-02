export const revision = 1;
export const states = ['PASSED', 'FAILED', 'DENIED', 'PARTIAL', 'PENDING', 'NO_DATA', 'INVALID_EVIDENCE',
  'EXPIRED', 'SOURCE_ERROR', 'EFFECT_UNKNOWN'] as const;
export type State = typeof states[number];

export interface Scope {
  commitSha: string;
  prHeadSha: string | null;
  runId: string;
  attempt: number;
}
export interface Source {
  key: string;
  label: string;
  platform: string | null;
  state: State;
  artifactId: string | null;
  expiresAt: string | null;
  files: { name: string; sha256: string }[];
}
export interface Gate { suite: string; state: string; passed: number | null; total: number | null }
export interface Product {
  status: string;
  gate: string;
  complete: boolean;
  gates: Gate[];
  counts: Record<string, number>;
  limitations: string[];
  logicalIds: string[];
  source: string;
}
export interface Receipt {
  id: string;
  invocation: string;
  producerRun: string;
  environment: string;
  version: number;
  attempt: number;
  mode: string;
  dataClass: string;
  execution: string;
  diagnostic: string;
  source: string;
  hashes: string[];
  limitations: string[];
}
export interface Execution {
  id: string;
  logicalId: string | null;
  runner: string;
  runnerId: string;
  platform: string;
  state: string;
  classification: string;
  control: boolean;
  source: string;
  receipt: string | null;
}
export interface Performance {
  invocation: string;
  tool: string;
  version: string;
  negative: boolean;
  result: string;
  requests: number | null;
  failures: number | null;
  windowMs: number | null;
  vus: number | null;
  warmup: number | null;
  p50: number | null;
  p95: number | null;
  p99: number | null;
  lcp: number | null;
  fcp: number | null;
  cls: number | null;
  tbt: number | null;
  rssKiB: number | null;
  cpuMs: number | null;
  source: string;
}
export interface Workflow {
  id: string;
  runtime: string;
  caseId: string;
  status: string;
  outcome: string;
  audit: string;
  provider: 'SIMULATED';
  activeMs: number | null;
  retries: number | null;
  invocations: number | null;
  approvals: string[];
  effects: number | null;
  trace: { id: string; parent: string | null; role: string; node: string; transition: string; attempt: number; version: number;
    approval: string | null; receipt: string | null }[];
  source: string;
  auditSource: string;
}
export interface LabResult {
  title: string;
  verdict: string;
  passed: number | null;
  total: number | null;
  detail: string;
  source: string;
}
export interface MemoryRun {
  platform: string;
  source: string;
  receipt: string;
  metrics: Record<'projected' | 'rejectedProjections' | 'currentSources' | 'expiredSources'
    | 'contaminated' | 'deletions' | 'cases' | 'mutations', number>;
}
export interface Snapshot {
  schemaVersion: 1;
  scope: Scope;
  sources: Source[];
  product: Product | null;
  receipts: Receipt[];
  executions: Execution[];
  performance: Performance[];
  workflows: Workflow[];
  memory?: MemoryRun[];
  lab: LabResult[];
}
export const shaPattern = /^[a-f0-9]{40}$/;
export const idPattern = /^[0-9]{1,20}$/;
export const repo = 'https://github.com/imalisani/qa-agents-demo';

export function ratio(numerator: number | null, denominator: number | null): string {
  if (numerator === null || denominator === null || denominator === 0) return 'Sin datos';
  return `${numerator} / ${denominator}`;
}

export function artifactUrl(scope: Scope, source: Source): string | null {
  if (!idPattern.test(scope.runId) || !source.artifactId || !idPattern.test(source.artifactId)) return null;
  return `${repo}/actions/runs/${scope.runId}/artifacts/${source.artifactId}`;
}

export function readSnapshot(value: unknown): Snapshot {
  if (!value || typeof value !== 'object') throw new Error('Formato de proyección inválido');
  const data = value as Snapshot;
  if (data.schemaVersion !== revision || !data.scope || !shaPattern.test(data.scope.commitSha)
    || !(data.scope.prHeadSha === null || shaPattern.test(data.scope.prHeadSha))
    || !idPattern.test(data.scope.runId) || !Number.isSafeInteger(data.scope.attempt) || data.scope.attempt < 1
    || ![data.sources, data.receipts, data.executions, data.performance, data.workflows, data.lab].every(Array.isArray)
    || data.sources.length > 24 || data.executions.length > 1200) {
    throw new Error('Versión, alcance o estructura incompatibles');
  }
  const sourceKeys = new Set(data.sources.map(source => source.key));
  if (sourceKeys.size !== data.sources.length || data.sources.some(source => !states.includes(source.state)
    || (source.artifactId !== null && !idPattern.test(source.artifactId)))) throw new Error('Inventario de fuentes inválido');
  if ([...data.receipts, ...data.executions, ...data.performance, ...data.workflows, ...data.lab, ...(data.memory ?? [])]
    .some(row => !sourceKeys.has(row.source))) throw new Error('Referencia de evidencia inválida');
  if (data.product !== null && (!sourceKeys.has(data.product.source) || !Array.isArray(data.product.gates)
      || !Array.isArray(data.product.logicalIds) || typeof data.product.counts !== 'object')) {
    throw new Error('Proyección de producto inválida');
  }
  return data;
}
