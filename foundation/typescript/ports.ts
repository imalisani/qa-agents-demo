import type { Outcome, ValidationContext } from './contracts.ts';
import type { Json, JsonObject } from './json.ts';

export type ContractValidator = (name: string, raw: string, context: ValidationContext) => Outcome;
export interface StateStore {
  read(runId: string): Promise<{ revision: number; state: JsonObject } | undefined>;
  compareAndSet(runId: string, expectedRevision: number, state: JsonObject): Promise<boolean>;
}
export interface Clock { now(): Date }
export interface IdGenerator { next(): string }
export type Limits = { timeoutMs: number; maxInputBytes: number; maxOutputBytes: number; maxAttempts: number };
export type Artifact = { id: string; bytes: number; sha256: string; mediaType: 'application/json' | 'text/plain' };
export interface EvidenceStore {
  write(bytes: Buffer, mediaType: Artifact['mediaType']): Promise<Artifact>;
  verify(ref: Artifact): Promise<boolean>;
}
export interface ReceiptWriter {
  record(receipt: JsonObject, context: ValidationContext): Promise<'WRITTEN' | 'DUPLICATE'>;
}
export type Effect = 'READ_ONLY' | 'LOCAL_EXECUTION';
export type TrustedExecutionContext = {
  runId: string;
  taskId: string;
  correlationId: string;
  commit: string;
  workingTreeDirty: boolean;
  environmentRef: string;
  permissions: ReadonlySet<Effect>;
  attempt: number;
};
export type PolicyRequest = { capability: string; context: TrustedExecutionContext };
export interface PolicyDecisionPort {
  decide(request: PolicyRequest): { allowed: boolean; reason: string };
}
export type ChildResult = {
  state: 'COMPLETED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED' | 'EFFECT_UNKNOWN';
  startedAt?: string;
  endedAt?: string;
  exitCode?: number;
  stdout: Buffer;
  reason: string;
};
export interface ExecutionAdapter {
  execute(input: Json, cwd: string, limits: Limits, clock: Clock, signal?: AbortSignal): Promise<ChildResult>;
}
