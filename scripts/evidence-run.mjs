import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
export const runFile = new URL('evidence/raw/run.json', root);

export function currentRunScope() {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== commit) {
    throw new Error('GITHUB_SHA does not identify the checked-out commit');
  }
  const workingTreeDirty = Boolean(execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], {
    cwd: root, encoding: 'utf8',
  }).trim());
  if (process.env.GITHUB_ACTIONS === 'true' && workingTreeDirty) {
    throw new Error('GitHub Actions evidence requires a clean checkout');
  }
  return {
    commit,
    workflowRunId: process.env.GITHUB_RUN_ID ?? null,
    attempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
    workingTreeDirty,
  };
}

export function createRun() {
  const scope = currentRunScope();
  return { ...scope, token: randomUUID(), startedAt: new Date().toISOString(), kind: 'actual' };
}

export function readRun() {
  try {
    return JSON.parse(readFileSync(runFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function sourceMetadata(suite) {
  return { qaEvidence: { run: readRun(), suite } };
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function reportRunId(run) {
  return run ? run.workflowRunId ?? 'local-' + run.token : null;
}
