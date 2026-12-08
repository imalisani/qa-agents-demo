import { spawn } from 'node:child_process';
import type { ChildResult, Clock, Limits } from './ports.ts';

type Command = { program: string; args: string[]; env?: NodeJS.ProcessEnv };

// The tool registry only dispatches a shipped, childless Node worker. The
// separate operator command also uses this function for trusted local runtimes.
export function runChild(command: Command, input: Buffer, cwd: string, limits: Limits,
  clock: Clock, signal?: AbortSignal): Promise<ChildResult> {
  const empty = Buffer.alloc(0);
  if (signal?.aborted) return Promise.resolve({ state: 'CANCELLED', reason: 'CANCELLED_BEFORE_START', stdout: empty });
  if (input.length > limits.maxInputBytes) return Promise.resolve({ state: 'FAILED', reason: 'INPUT_LIMIT', stdout: empty });

  return new Promise(resolve => {
    const child = spawn(command.program, command.args, {
      cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
        ...(command.env ?? {}) },
    });
    let startedAt: string | undefined;
    let forced: ChildResult['state'] | undefined;
    let reason = 'EXIT';
    let bytes = 0;
    let cleanup: NodeJS.Timeout | undefined;
    let finished = false;
    const stdout: Buffer[] = [];
    const finish = (result: ChildResult) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(cleanup);
      signal?.removeEventListener('abort', cancel);
      resolve(result);
    };
    const stop = (state: ChildResult['state'], code: string) => {
      if (forced || finished) return;
      forced = state;
      reason = code;
      child.kill('SIGKILL');
      cleanup = setTimeout(() => finish({ state: 'EFFECT_UNKNOWN', startedAt, reason: 'CLOSE_UNCONFIRMED',
        stdout: Buffer.concat(stdout) }), 3000);
    };
    const cancel = () => stop('CANCELLED', 'CANCELLED');
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => stop('TIMED_OUT', 'TIMEOUT'), limits.timeoutMs);
    if (signal?.aborted) cancel();
    child.once('spawn', () => {
      startedAt = clock.now().toISOString();
      if (forced) child.kill('SIGKILL');
    });
    child.once('error', () => {
      // An error after spawn can concern termination. Wait for close then.
      if (!startedAt) finish({ state: forced ?? 'FAILED', reason: forced ? reason : 'SPAWN_FAILED', stdout: empty });
    });
    child.stdin.on('error', () => { /* A terminating child can close stdin before reading it. */ });
    child.stdin.end(input);
    const collect = (chunk: Buffer, keep: boolean) => {
      if (finished) return;
      bytes += chunk.length;
      if (bytes > limits.maxOutputBytes) { stop('FAILED', 'OUTPUT_LIMIT'); return; }
      if (keep) stdout.push(chunk);
    };
    child.stdout.on('data', (chunk: Buffer) => collect(chunk, true));
    child.stderr.on('data', (chunk: Buffer) => collect(chunk, false));
    child.once('close', code => {
      const state = forced ?? (code === 0 ? 'COMPLETED' : 'FAILED');
      finish({ state, startedAt, endedAt: startedAt ? clock.now().toISOString() : undefined,
        exitCode: code ?? undefined, stdout: Buffer.concat(stdout), reason: code === 0 && !forced ? 'OK' : reason });
    });
  });
}
