import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { idPattern, shaPattern, type Scope, type Source } from './model.ts';

export type Doc = Record<string, unknown>;
export function check(value: unknown): asserts value {
  if (!value) throw new Error('Evidencia fuera de contrato');
}
export function object(value: unknown): Doc {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return value as Doc;
}
export function array(value: unknown): Doc[] {
  check(Array.isArray(value) && value.length <= 2000);
  return value.map(object);
}
export function count(value: unknown): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
  return value;
}
export function metric(value: unknown): number {
  check(typeof value === 'number' && Number.isFinite(value) && value >= 0);
  return value;
}
// Public identities and labels are selected fields, with no paths, URLs or markup.
export function label(value: unknown): string {
  check(typeof value === 'string' && /^[a-zA-Z0-9 ._:@()+[\],-]{1,150}$/.test(value)
    && !/[A-Z]:/i.test(value) && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value));
  return value;
}
export function digest(data: Buffer): string { return createHash('sha256').update(data).digest('hex'); }

export function sameScope(doc: Doc, scope: Scope) {
  check((doc.commitSha ?? doc.commit) === scope.commitSha && (doc.workflowRunId ?? doc.runId ?? doc.run) === scope.runId
    && (doc.attempt === scope.attempt || doc.attempt === String(scope.attempt)) && doc.workingTreeDirty !== true);
}
export function loadScope(): Scope {
  const { GITHUB_SHA, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, DASHBOARD_PR_HEAD } = process.env;
  check(GITHUB_SHA && shaPattern.test(GITHUB_SHA) && GITHUB_RUN_ID && idPattern.test(GITHUB_RUN_ID)
    && GITHUB_RUN_ATTEMPT && /^[1-9][0-9]{0,5}$/.test(GITHUB_RUN_ATTEMPT)
    && (!DASHBOARD_PR_HEAD || shaPattern.test(DASHBOARD_PR_HEAD)));
  return { commitSha: GITHUB_SHA, runId: GITHUB_RUN_ID, attempt: Number(GITHUB_RUN_ATTEMPT), prHeadSha: DASHBOARD_PR_HEAD || null };
}

export interface ManifestEntry { name: string; id: string; expired: boolean; expiresAt: string }
export function loadManifest(path: string): Map<string, ManifestEntry> {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  check(Array.isArray(parsed) && parsed.length <= 8);
  const mapped = new Map<string, ManifestEntry>();
  for (const page of parsed.map(object)) {
    for (const entry of array(page.artifacts)) {
      check(typeof entry.name === 'string' && /^[a-z0-9.-]{1,160}$/.test(entry.name)
        && typeof entry.expired === 'boolean' && typeof entry.expires_at === 'string'
        && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(entry.expires_at));
      const id = String(count(entry.id));
      check(id !== '0' && !mapped.has(entry.name));
      mapped.set(entry.name, { name: entry.name, id, expired: entry.expired, expiresAt: entry.expires_at });
    }
  }
  return mapped;
}

export class Input {
  readonly root: string;
  readonly source: Source;
  constructor(base: string, prefix: string, title: string, platform: string | null, scope: Scope, manifest: Map<string, ManifestEntry>) {
    const name = `${prefix}-${scope.runId}-${scope.attempt}`;
    const entry = manifest.get(name);
    this.root = resolve(base, name);
    this.source = { key: prefix, label: title, platform, state: 'PENDING', artifactId: entry?.id ?? null,
      expiresAt: entry?.expiresAt ?? null, files: [] };
    if (entry?.expired) this.source.state = 'EXPIRED';
    else if (entry) this.source.state = existsSync(this.root) ? 'PASSED' : 'SOURCE_ERROR';
  }

  private safePath(name: string): string {
    const candidate = resolve(this.root, name);
    check(candidate.startsWith(this.root + sep));
    for (let cursor = candidate; cursor !== this.root; cursor = resolve(cursor, '..')) {
      check(!lstatSync(cursor).isSymbolicLink());
    }
    check(!lstatSync(this.root).isSymbolicLink());
    return candidate;
  }

  read(name: string): Buffer {
    const input = this.safePath(name);
    const stat = lstatSync(input);
    check(stat.isFile() && stat.size > 0 && stat.size <= 12 * 1024 * 1024);
    const bytes = readFileSync(input);
    if (!this.source.files.some(file => file.name === name)) {
      this.source.files.push({ name, sha256: digest(bytes) });
    }
    return bytes;
  }
  json(name: string): Doc { return object(JSON.parse(this.read(name).toString('utf8'))); }

  select(file: string): string[] {
    const matches: string[] = [];
    let entries = 0;
    const scan = (directory: string, depth: number) => {
      check(depth < 8);
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        check(++entries <= 2400 && !entry.isSymbolicLink());
        const path = join(directory, entry.name);
        if (entry.name === file || (file === '*.receipt.json' && entry.name.endsWith('.receipt.json'))) {
          check(entry.isFile());
          matches.push(relative(this.root, path).split(sep).join('/'));
        } else if (entry.isDirectory()) scan(path, depth + 1);
      }
    };
    check(lstatSync(this.root).isDirectory());
    scan(this.root, 0);
    return matches.sort();
  }

  with<T>(callback: () => T): T | null {
    if (this.source.state !== 'PASSED') return null;
    try { return callback(); }
    catch (error) {
      this.source.state = error instanceof Error && 'code' in error ? 'SOURCE_ERROR' : 'INVALID_EVIDENCE';
      this.source.files = [];
      // Raw values and machine paths are intentionally absent from the exported view and logs.
      console.error('Evidence rejected:', this.source.key, this.source.state);
      return null;
    }
  }
}
