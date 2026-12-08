import { readFileSync } from 'node:fs';
import { Ajv, type AnySchema, type ValidateFunction } from 'ajv';
import { canonical, JsonInputError, parseJson, sha256, type Json, type JsonObject } from './json.ts';

export type Outcome = { stage: 'wire' | 'structural' | 'semantic' | 'accepted'; code: string; digest?: string };
export type ValidationContext = {
  runId: string;
  taskId?: string;
  correlationId?: string;
  now?: string;
  rootMessage?: boolean;
  principal?: string;
  validationStatus?: string;
  seenMessageDigest?: string;
  references?: Record<string, { type: string; runId: string; taskId?: string; correlationId?: string; fingerprint?: string }>;
  approvals?: { principal: string; approver: string; fingerprint: string; scope: JsonObject };
  invocation?: { id: string; attempt: number; producer: JsonObject; mode: string; commit: string;
    environmentRef: string; workingTreeDirty: boolean; dataClass: string };
};

const base = new URL('../contracts/', import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, base), 'utf8'));
const manifest = read('registry.json') as { contracts: Record<string, string>; dialect: string };
const ajv = new Ajv({ strict: false, strictNumbers: true, ownProperties: true });
const validators = new Map<string, ValidateFunction>();
for (const [id, file] of Object.entries(manifest.contracts)) {
  const schema = read(file) as AnySchema & { $schema?: string };
  if (schema.$schema !== manifest.dialect || !ajv.validateSchema(schema)) throw new Error('Invalid canonical schema: ' + id);
  validators.set(id, ajv.compile(schema));
}

export const toolShapes = read('tool-schemas.json') as Record<string, { input: AnySchema; output: AnySchema }>;
export const compile = (schema: AnySchema) => ajv.compile(schema);

const asObject = (v: Json) => v as JsonObject;
const records = (v: Json) => v as JsonObject[];
const validDate = (v: Json) => {
  if (typeof v !== 'string' || !/^[0-9]{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) || v.startsWith('0000')) return false;
  const ms = Date.parse(v);
  return Number.isFinite(ms) && new Date(ms).toISOString() === v;
};
const before = (a: Json, b: Json) => String(a) < String(b);
const elapsed = (a: Json, b: Json) => Date.parse(String(b)) - Date.parse(String(a));
const fields = (row: JsonObject, ...names: string[]) => names.some(name => Object.hasOwn(row, name));
const same = (left: Json, right: Json) => canonical(left) === canonical(right);

export function fingerprint(value: Pick<JsonObject, 'toolId' | 'toolVersion' | 'capability' | 'scope' | 'input'>): string {
  const { toolId, toolVersion, capability, scope, input } = value;
  return sha256(canonical({ algorithm: 'jcs-integer-v1', toolId, toolVersion, capability, scope, input }));
}

function semantic(name: string, d: JsonObject, c: ValidationContext): string {
  if (d.runId !== c.runId || (d.taskId !== undefined && d.taskId !== c.taskId) ||
      (d.correlationId !== undefined && d.correlationId !== c.correlationId)) return 'SCOPE';
  const validRefs = (refs: JsonObject[]) => refs.every(r => {
    if (!c.references || !Object.hasOwn(c.references, String(r.id))) return false;
    const match = c.references[String(r.id)];
    return match.type === r.type && match.runId === c.runId &&
      (match.taskId === undefined || match.taskId === c.taskId) &&
      (match.correlationId === undefined || match.correlationId === c.correlationId);
  });
  const evidence = records(d.evidenceRefs ?? []);
  if (!validRefs(evidence)) return 'REFERENCE';

  if (name === 'workflow-state') {
    const budget = asObject(asObject(d.budget).wallMs);
    if (BigInt(Number(budget.reserved)) + BigInt(Number(budget.used)) > BigInt(Number(budget.limit))) return 'BUDGET';
    const refs = [...records(d.decisions), ...records(d.approvals), ...records(d.checkpointRefs),
      ...records(d.confirmedRequirements).flatMap(r => [asObject(r.sourceRef), asObject(r.decisionRef)]),
      ...records(d.ambiguities).map(r => asObject(r.sourceRef)),
      ...records(d.risks).map(r => asObject(r.basisRef))];
    if (!validRefs(refs)) return 'REFERENCE';
  }
  if (name === 'agent-message') {
    if (!validDate(d.timestamp)) return 'TIME';
    if (d.producer !== c.principal || d.validationStatus !== c.validationStatus) return 'AUTHORITY';
    if ((c.rootMessage === true) !== (d.causationId === undefined)) return 'REFERENCE';
    if (d.causationId !== undefined && !validRefs([{id:d.causationId,type:'event'}])) return 'REFERENCE';
    if (c.seenMessageDigest && c.seenMessageDigest !== sha256(canonical(d))) return 'MESSAGE_CONFLICT';
  }
  if (name === 'tool-invocation') {
    const reference = asObject(d.authorizationRef);
    if (!validRefs([reference])) return 'REFERENCE';
    const authority = c.references?.[String(reference.id)];
    if (!authority || authority.taskId !== d.taskId || authority.correlationId !== d.correlationId) return 'REFERENCE';
    const { toolId, toolVersion, capability, scope, input } = d;
    if (authority.fingerprint !== fingerprint({ toolId,toolVersion,capability,scope,input })) return 'AUTHORITY';
  }
  if (name === 'execution-receipt') {
    const inv = c.invocation;
    if (!inv || d.invocationId !== inv.id || d.attempt !== inv.attempt ||
        d.environmentRef !== inv.environmentRef || d.commitSha !== inv.commit ||
        d.workingTreeDirty !== inv.workingTreeDirty) return 'SCOPE';
    if (!same(d.producer, inv.producer)) return 'PRODUCER';
    if (d.mode !== inv.mode || d.dataClass !== inv.dataClass) return 'MODE';
    if (![d.recordedAt,d.startedAt,d.endedAt].filter(v => v !== undefined).every(validDate) ||
        (d.startedAt !== undefined && before(d.recordedAt,d.startedAt)) ||
        (d.endedAt !== undefined && (before(d.endedAt,d.startedAt) || before(d.recordedAt,d.endedAt) ||
          elapsed(d.startedAt,d.endedAt) !== d.durationMs))) return 'TIME';
    const summary = asObject(d.resultSummary);
    const artifacts = records(d.artifacts);
    if (BigInt(Number(summary.passed)) + BigInt(Number(summary.failed)) !== BigInt(Number(summary.executedCases))) return 'COUNTS';
    if (new Set(artifacts.map(a => a.id)).size !== artifacts.length) return 'DUPLICATE_ARTIFACT';
    const notRun = d.executionStatus === 'DENIED' || d.executionStatus === 'NOT_RUN';
    if (notRun !== (d.mode === 'NOT_DISPATCHED')) return 'MODE';
    if (notRun && (d.dataClass !== 'NOT_APPLICABLE' || artifacts.length || summary.executedCases !== 0 ||
        fields(d,'startedAt','endedAt','durationMs','exitCode','logicalScenarioId','runnerTestId') ||
        (summary.caseStatus !== undefined && summary.caseStatus !== 'NOT_RUN'))) return 'DENIAL';
    if (!notRun && d.dataClass === 'NOT_APPLICABLE') return 'MODE';
    if (d.executionStatus !== 'COMPLETED' && (summary.executedCases !== 0 ||
        (summary.caseStatus !== undefined && !['NOT_RUN','INVALID_EVIDENCE'].includes(String(summary.caseStatus))))) return 'COUNTS';
    if (summary.caseStatus === 'PASSED' && (summary.passed !== 1 || summary.failed !== 0) ||
        summary.caseStatus === 'FAILED' && (summary.failed !== 1 || summary.passed !== 0)) return 'COUNTS';
    if (d.executionStatus === 'COMPLETED' && d.mode === 'REAL_EXECUTION' && artifacts.length === 0) return 'EVIDENCE';
  }
  if (name === 'human-approval') {
    if (!c.approvals || d.authorizedIdentity !== c.approvals.principal || d.approvedBy !== c.approvals.approver ||
        d.actionFingerprint !== c.approvals.fingerprint || !same(d.authorizedScope,c.approvals.scope)) return 'AUTHORITY';
    const log = records(d.consumptionLog);
    const revocation = d.revocation ? asObject(d.revocation) : undefined;
    if (!c.now || ![d.issuedAt,d.expiresAt,c.now,...log.map(e => e.at),...(revocation ? [revocation.at] : [])].every(validDate) ||
        !before(d.issuedAt,d.expiresAt) || before(c.now,d.issuedAt) ||
        (revocation && (before(revocation.at,d.issuedAt) || before(c.now,revocation.at))) ||
        log.some(e => before(e.at,d.issuedAt) || !before(e.at,d.expiresAt) || before(c.now!,e.at))) return 'TIME';
    if (d.status === 'APPROVED' && !before(c.now,d.expiresAt)) return 'EXPIRED';
    if ((d.status === 'CONSUMED' && log.length !== 1) ||
        (log.length === 1 && d.status !== 'CONSUMED' && d.status !== 'REVOKED') ||
        (revocation && log.some(e => before(revocation.at,e.at))) ||
        (d.status === 'EXPIRED' && before(c.now,d.expiresAt))) return 'APPROVAL_STATE';
  }
  if (name === 'evaluation-result') {
    if (!validRefs([asObject(d.targetRef)])) return 'REFERENCE';
    if ((d.verdict === 'PASS' || d.verdict === 'FAIL') && evidence.length === 0) return 'EVIDENCE';
    const scale = asObject(asObject(d.metric).scale);
    if (Number(scale.min) >= Number(scale.max) || (d.score !== undefined &&
        (Number(d.score) < Number(scale.min) || Number(d.score) > Number(scale.max) ||
          !['PASS','FAIL'].includes(String(d.verdict))))) return 'METRIC';
  }
  return 'OK';
}

export function validate(name: string, raw: string, context: ValidationContext): Outcome {
  let input: Json;
  try { input = parseJson(raw); }
  catch (error) {
    if (error instanceof JsonInputError) return { stage: 'wire', code: error.message };
    throw error;
  }
  const schema = validators.get(name);
  if (!schema) return { stage: 'structural', code: 'CONTRACT' };
  if (!input || Array.isArray(input) || typeof input !== 'object') return { stage: 'structural', code: 'SCHEMA' };
  if (Object.hasOwn(input, 'schemaVersion') && typeof input.schemaVersion === 'number' && input.schemaVersion !== 1) {
    return { stage: 'structural', code: 'VERSION' };
  }
  if (!schema(input)) return { stage: 'structural', code: 'SCHEMA' };
  const code = semantic(name, input, context);
  return { stage: code === 'OK' ? 'accepted' : 'semantic', code };
}
