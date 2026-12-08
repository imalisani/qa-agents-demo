import { fileURLToPath } from 'node:url';
import { realpath } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { compile, fingerprint, toolShapes, validate } from './contracts.ts';
import { canonical, parseJson, type Json, type JsonObject } from './json.ts';
import { runChild } from './process.ts';
import type { ChildResult, Clock, Effect, ExecutionAdapter, Limits, PolicyDecisionPort, TrustedExecutionContext } from './ports.ts';

const nodeWorker = fileURLToPath(new URL('./worker.ts', import.meta.url));
const scratchRoot = fileURLToPath(new URL('../../test-results/lab-foundation/', import.meta.url));
type Entry = {
  toolId: string;
  version: string;
  capability: string;
  effects: readonly Effect[];
  environments: readonly string[];
  limits: Limits;
  requiresApproval: boolean;
  requiredHostControls: readonly string[];
  input: ReturnType<typeof compile>;
  output: ReturnType<typeof compile>;
  adapter: ExecutionAdapter;
};

function entry(operation: 'read' | 'execute', capability: string, effect: Effect,
  timeoutMs: number): Entry {
  const shape = toolShapes[operation];
  return {
    toolId: 'foundation-' + operation,
    version: '1',
    capability, effects: [effect], environments: ['lab-scratch'],
    limits: { timeoutMs, maxInputBytes: 512, maxOutputBytes: 8192, maxAttempts: 1 },
    requiresApproval: false, requiredHostControls: [],
    input: compile(shape.input), output: compile(shape.output),
    adapter: { execute: (input, cwd, limits, clock, signal) =>
      runChild({ program: process.execPath, args: [nodeWorker, operation] },
        Buffer.from(canonical(input)), cwd, limits, clock, signal) },
  };
}

const registered = [
  entry('read','read-registry-summary','READ_ONLY',5000),
  entry('execute','controlled-increment','LOCAL_EXECUTION',2500),
];
const registry: ReadonlyMap<string, Entry> = new Map(registered.map(tool => [tool.capability, tool]));

export const defaultPolicy: PolicyDecisionPort = {
  decide({ capability, context }) {
    const candidate = registry.get(capability);
    if (!candidate) return { allowed: false, reason: 'UNKNOWN_CAPABILITY' };
    if (!candidate.environments.includes(context.environmentRef)) return { allowed: false, reason: 'ENVIRONMENT' };
    if (!candidate.effects.every(permission => context.permissions.has(permission))) return { allowed: false, reason: 'PERMISSION' };
    if (candidate.requiredHostControls.length !== 0) return { allowed: false, reason: 'HOST_CONTROL_UNAVAILABLE' };
    if (candidate.requiresApproval) return { allowed: false, reason: 'APPROVAL_REQUIRED' };
    if (!Number.isInteger(context.attempt) || context.attempt < 1 || context.attempt > candidate.limits.maxAttempts) {
      return { allowed: false, reason: 'ATTEMPT_LIMIT' };
    }
    return { allowed: true, reason: 'OK' };
  },
};

export async function dispatch(capability: string, rawInput: string, context: TrustedExecutionContext,
  cwd: string, clock: Clock, invocationId: string, signal?: AbortSignal): Promise<{
    decision: string; result?: ChildResult; invocation?: JsonObject; output?: JsonObject;
  }> {
  const policy = defaultPolicy.decide({ capability, context });
  if (!policy.allowed) return { decision: policy.reason, result: undefined };
  try {
    const physical = await realpath(cwd);
    const fromRoot = relative(scratchRoot, physical);
    if (physical !== cwd || fromRoot === '' || fromRoot === '..' || fromRoot.includes(sep) ||
        await realpath(scratchRoot) !== fileURLToPath(new URL('../../test-results/lab-foundation', import.meta.url))) {
      return { decision:'WORK_DIRECTORY', result:undefined };
    }
  } catch {
    return { decision:'WORK_DIRECTORY', result:undefined };
  }
  const candidate = registry.get(capability)!;
  if (Buffer.byteLength(rawInput, 'utf8') > candidate.limits.maxInputBytes) {
    return { decision: 'INPUT_LIMIT', result: undefined };
  }
  let input: Json;
  try { input = parseJson(rawInput); }
  catch { return { decision: 'INPUT_INVALID', result: undefined }; }
  if (!candidate.input(input)) return { decision: 'INPUT_INVALID', result: undefined };
  if (signal?.aborted) return { decision: 'CANCELLED_BEFORE_START', result: undefined };
  const logical = { toolId:candidate.toolId, toolVersion:candidate.version, capability,
    scope:{ environmentRef:context.environmentRef }, input };
  const authorizationId = 'auth-' + invocationId;
  const invocation = { ...logical, schemaVersion:1, invocationId, runId:context.runId, taskId:context.taskId,
    correlationId:context.correlationId, requiredPermissions:[...candidate.effects],
    authorizationRef:{ id:authorizationId, type:'authorization' }, timeoutMs:candidate.limits.timeoutMs,
    resourceLimits:{ maxInputBytes:candidate.limits.maxInputBytes,maxOutputBytes:candidate.limits.maxOutputBytes },
    idempotencyKey:fingerprint(logical), expectedOutputContract:candidate.toolId + '@' + candidate.version,
    attempt:context.attempt };
  const authorization = { runId:context.runId, taskId:context.taskId, correlationId:context.correlationId,
    references:{ [authorizationId]:{ type:'authorization',runId:context.runId,
      taskId:context.taskId,correlationId:context.correlationId,fingerprint:fingerprint(logical) } } };
  if (validate('tool-invocation',canonical(invocation),authorization).code !== 'OK') {
    return { decision:'INVOCATION_INVALID', result:undefined };
  }
  const result = await candidate.adapter.execute(input, cwd, candidate.limits, clock, signal);
  return { decision: 'OK', ...validateAdapterOutput(result, candidate.output), invocation };
}

export function validateAdapterOutput(result: ChildResult, outputSchema: ReturnType<typeof compile>): {
  result: ChildResult; output?: JsonObject;
} {
  if (result.state !== 'COMPLETED') return { result };
  try {
    const decoded = parseJson(new TextDecoder('utf-8', { fatal: true }).decode(result.stdout));
    if (outputSchema(decoded)) return { result, output: decoded as JsonObject };
  } catch { /* An invalid result is a failed infrastructure outcome. */ }
  return { result: { ...result, state: 'FAILED', reason: 'OUTPUT_INVALID' } };
}
