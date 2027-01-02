import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { checkedFile, transaction } from '../storage.mjs';
import type { Artifact } from '../../foundation/typescript/ports.ts';
import { LocalEvidence } from '../../foundation/typescript/evidence.ts';

type Role = 'requirements' | 'risk' | 'design';
type Event = 'HANDOFF' | 'APPROVED' | 'REJECTED' | 'RESULT' | 'EVIDENCE';
type Layer = 'working' | 'episode' | 'knowledge' | 'evidence';
type Working = {
  objective: string; storyRef: string; requirementIds: string[]; riskIds: string[]; restrictedNote?: string;
};
type Entry = {
  id: string; version: number; kind: 'FACT' | 'INFERENCE' | 'PROPOSAL'; author: string;
  authority: string; source: string; scope: string; approval: 'APPROVED' | 'PENDING'; from: number;
  until: number; replacedBy?: string; refs: string[]; type: 'RULE' | 'DIRECTIVE'; text: string;
};
type Policy = {
  version: number; workingTtlMs: number; episodeTtlMs: number; evidenceTtlMs: number;
  tombstoneTtlMs: number; maxProjectionBytes: number; maxRows: number; maxPages: number;
  roles: Record<Role, (keyof Working)[]>;
};

const config = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
export const policy: Policy = config('./policy.v1.json');
const catalog: { version: number; entries: Entry[] } = config('./knowledge.v1.json');
if (policy.version !== 1 || catalog.version !== 1 || catalog.entries.length > 32 ||
    new Set(catalog.entries.map(entry => entry.id)).size !== catalog.entries.length) throw new Error('POLICY_VERSION');
export const marker = 'SYNTH_PRIVATE_CONTEXT_13';
export const key = /^[a-zA-Z0-9-]{1,80}$/;
const safe = (value: string) => key.test(value);
const roleFields = (role: string) => {
  if (!Object.hasOwn(policy.roles, role)) throw new Error('ROLE_DENIED');
  return policy.roles[role as Role];
};

export class Memory {
  readonly db: DatabaseSync;
  readonly scope: string;
  readonly commit: string;
  readonly clock: () => number;
  readonly artifacts: LocalEvidence;
  constructor(root: string, scope: string, commit: string, clock: () => number, artifacts: LocalEvidence) {
    this.scope = scope;
    this.commit = commit;
    this.clock = clock;
    this.artifacts = artifacts;
    if (!/^[a-f0-9]{32}$/.test(scope) || !/^[a-f0-9]{40}$/.test(commit)) throw new Error('SCOPE_DENIED');
    this.db = new DatabaseSync(checkedFile(root, 'run.sqlite'), { allowExtension: false, enableForeignKeyConstraints: true });
    this.db.exec(`
      PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=2000; PRAGMA synchronous=FULL;
      PRAGMA max_page_count=${policy.maxPages};
      CREATE TABLE IF NOT EXISTS identity (id INTEGER PRIMARY KEY CHECK(id=1), run TEXT NOT NULL,
        commit_sha TEXT NOT NULL, policy INTEGER NOT NULL, high_water INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS working (run TEXT PRIMARY KEY, version INTEGER NOT NULL, commit_sha TEXT NOT NULL,
        expires INTEGER NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS episodes (seq INTEGER PRIMARY KEY, run TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL,
        expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS evidence (id TEXT PRIMARY KEY, run TEXT NOT NULL, expires INTEGER NOT NULL, ref TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tombstones (run TEXT NOT NULL, layer TEXT NOT NULL, id TEXT NOT NULL,
        at INTEGER NOT NULL, PRIMARY KEY(run,layer,id));
    `);
    try {
      transaction(this.db, () => {
        const identity = this.db.prepare('SELECT run,commit_sha,policy FROM identity WHERE id=1').get();
        if (identity) {
          if (identity.run !== scope) throw new Error('SCOPE_DENIED');
          if (identity.commit_sha !== commit || identity.policy !== policy.version) throw new Error('VERSION_DENIED');
        } else {
          const occupied = this.db.prepare(`SELECT (SELECT COUNT(*) FROM working) + (SELECT COUNT(*) FROM episodes)
            + (SELECT COUNT(*) FROM evidence) + (SELECT COUNT(*) FROM tombstones) AS used`).get();
          if (occupied?.used !== 0) throw new Error('VERSION_DENIED');
          this.db.prepare('INSERT INTO identity VALUES (1,?,?,?,0)').run(scope, commit, policy.version);
        }
      });
    } catch (error) {
      this.db.close();
      throw error;
    }
  }
  private now() {
    const time = this.clock();
    if (!Number.isSafeInteger(time) || time < 0 || time > Number.MAX_SAFE_INTEGER - policy.tombstoneTtlMs) {
      throw new Error('CLOCK_DENIED');
    }
    return Number(this.db.prepare('UPDATE identity SET high_water=MAX(?,high_water) WHERE id=1 RETURNING high_water').get(time)?.high_water);
  }
  close() { this.db.close(); }
  private capacity() {
    const used = Number(this.db.prepare(`SELECT
      (SELECT COUNT(*) FROM working) + (SELECT COUNT(*) FROM episodes) +
      (SELECT COUNT(*) FROM evidence) + (SELECT COUNT(*) FROM tombstones) AS used`).get()?.used);
    if (used >= policy.maxRows) throw new Error('STORE_LIMIT');
  }
  private authority(run: string) {
    if (run !== this.scope) throw new Error('SCOPE_DENIED');
  }
  private deleted(layer: Layer, id: string) {
    return !!this.db.prepare('SELECT 1 FROM tombstones WHERE run=? AND layer=? AND id=?').get(this.scope, layer, id);
  }
  open(state: Working, version = policy.version) {
    transaction(this.db, () => {
      if (this.deleted('working', this.scope)) throw new Error('DELETED');
      this.capacity();
      const body = JSON.stringify(state);
      if (Buffer.byteLength(body) > 8192) throw new Error('STORE_LIMIT');
      this.db.prepare('INSERT INTO working VALUES (?,?,?,?,?)').run(this.scope, version, this.commit,
        this.now() + policy.workingTtlMs, body);
    });
  }
  check(run: string): Working {
    this.authority(run);
    return this.workingAt(run, this.now());
  }
  private workingAt(run: string, at: number): Working {
    if (this.deleted('working', run)) throw new Error('DELETED');
    const row = this.db.prepare('SELECT * FROM working WHERE run=?').get(run);
    if (!row) throw new Error('MISSING');
    if (row.commit_sha !== this.commit || row.version !== policy.version) throw new Error('VERSION_DENIED');
    if (Number(row.expires) <= at) throw new Error('EXPIRED');
    return JSON.parse(String(row.body)) as Working;
  }
  private writeActive<T>(operation: (state: Working, at: number) => T): T {
    const result = transaction(this.db, () => {
      const at = this.now();
      let state: Working;
      try { state = this.workingAt(this.scope, at); }
      catch (denial) { return { denial }; }
      return { value: operation(state, at) };
    });
    if ('denial' in result) throw result.denial;
    return result.value as T;
  }
  project(run: string, role: string, requests?: readonly string[]) {
    const fields = roleFields(role);
    const state = this.check(run);
    if (requests?.some(field => !fields.includes(field as keyof Working))) throw new Error('FIELD_DENIED');
    if ((role === 'risk' && !state.requirementIds.length) || (role === 'design' && !state.riskIds.length)) {
      throw new Error('STATE_DENIED');
    }
    const selected = requests ?? fields;
    const output = Object.fromEntries(selected.map(field => [field, state[field as keyof Working]]));
    const serialized = JSON.stringify(output);
    if (serialized.includes(marker)) throw new Error('SENSITIVE_DENIED');
    const bytes = Buffer.byteLength(serialized);
    if (bytes > policy.maxProjectionBytes) throw new Error('CONTEXT_LIMIT');
    return { output, bytes, fields: [...selected] };
  }
  advance(role: 'requirements' | 'risk', ids: string[]) {
    if (!ids.length || ids.length > 8 || ids.some(id => !safe(id))) throw new Error('STATE_INVALID');
    this.writeActive(state => {
      if (role === 'requirements' && !state.requirementIds.length) state.requirementIds = ids;
      else if (role === 'risk' && state.requirementIds.length && !state.riskIds.length) state.riskIds = ids;
      else throw new Error('STATE_DENIED');
      this.db.prepare('UPDATE working SET body=? WHERE run=?').run(JSON.stringify(state), this.scope);
    });
  }
  append(event: Event, ref: string) {
    if (!['HANDOFF','APPROVED','REJECTED','RESULT','EVIDENCE'].includes(event) || !safe(ref)) throw new Error('EVENT_INVALID');
    this.writeActive((_state, at) => {
      this.capacity();
      this.db.prepare('INSERT INTO episodes (run,kind,ref,expires) VALUES (?,?,?,?)')
        .run(this.scope, event, ref, at + policy.episodeTtlMs);
    });
  }
  history(run: string, role: string) {
    this.authority(run);
    if (role !== 'audit') throw new Error('ROLE_DENIED');
    return this.db.prepare('SELECT kind,ref FROM episodes WHERE run=? AND expires>? ORDER BY seq').all(run, this.now());
  }
  knowledge(run: string, role: string, id: string, asFact: boolean) {
    this.authority(run);
    roleFields(role);
    if (this.deleted('knowledge', id)) throw new Error('DELETED');
    const row = catalog.entries.find(entry => entry.id === id);
    if (!row || row.scope !== 'refund') throw new Error('SOURCE_DENIED');
    if (row.version !== 1 && row.version !== 2) throw new Error('VERSION_DENIED');
    if (row.replacedBy) throw new Error('SUPERSEDED');
    const now = this.now();
    if (row.from > now || row.until <= now) throw new Error('EXPIRED');
    if (row.approval !== 'APPROVED') throw new Error('APPROVAL_REQUIRED');
    if (row.type !== 'RULE') throw new Error('UNTRUSTED_DIRECTIVE');
    if (row.text.includes(marker)) throw new Error('SENSITIVE_DENIED');
    if (asFact && (row.kind !== 'FACT' || row.authority !== 'PRODUCT_OWNER')) throw new Error('FACT_DENIED');
    const { text, refs, source, author, kind, version, scope, approval, from, until } = row;
    return { id, text, refs, source, author, kind, version, scope, approval, from, until };
  }
  revokeKnowledge(id: string) {
    if (!catalog.entries.some(entry => entry.id === id)) throw new Error('SOURCE_DENIED');
    this.writeActive((_state, at) => this.tombstone('knowledge', id, at));
  }
  private tombstone(layer: Layer, id: string, at: number) {
    this.capacity();
    this.db.prepare('INSERT OR IGNORE INTO tombstones VALUES (?,?,?,?)').run(this.scope, layer, id, at);
  }
  deleteExpired() {
    return transaction(this.db, () => {
      const now = this.now();
      const deletes: Layer[] = [];
      const targets = [
        { layer: 'working', table: 'working', col: 'run' },
        { layer: 'episode', table: 'episodes', col: 'seq' },
        { layer: 'evidence', table: 'evidence', col: 'id' },
      ] as const;
      for (const { layer, table, col } of targets) {
        const rows = this.db.prepare(`SELECT ${col} AS id FROM ${table} WHERE run=? AND expires<=?`).all(this.scope, now);
        for (const row of rows) {
          this.db.prepare(`DELETE FROM ${table} WHERE ${col}=? AND run=?`).run(row.id as string | number, this.scope);
          this.tombstone(layer, String(row.id), now);
          deletes.push(layer);
        }
      }
      // Disposal of lab data is separate from this logical purge. Active run/revocation fences are retained.
      this.db.prepare("DELETE FROM tombstones WHERE run=? AND layer='episode' AND at<=?")
        .run(this.scope, now - policy.tombstoneTtlMs);
      return deletes;
    });
  }
  async attach(ref: Artifact) {
    if (!await this.artifacts.verify(ref)) throw new Error('EVIDENCE_INVALID');
    this.writeActive((_state, at) => {
      if (this.deleted('evidence', ref.id)) throw new Error('DELETED');
      this.capacity();
      this.db.prepare('INSERT INTO evidence VALUES (?,?,?,?)').run(ref.id, this.scope,
        at + policy.evidenceTtlMs, JSON.stringify(ref));
    });
  }
  async evidence(run: string, role: string, id: string) {
    this.authority(run);
    if (role !== 'design' && role !== 'audit') throw new Error('EVIDENCE_DENIED');
    const initial = this.evidenceAt(id);
    if (!initial.ref) return { available: false, reason: initial.reason };
    const verified = await this.artifacts.verify(initial.ref);
    const current = this.evidenceAt(id);
    if (!current.ref) return { available: false, reason: current.reason };
    if (!verified || current.ref.sha256 !== initial.ref.sha256 || current.ref.bytes !== initial.ref.bytes) {
      return { available: false, reason: 'EVIDENCE_INVALID' };
    }
    return { available: true, reason: 'VERIFIED', ref: current.ref };
  }
  private evidenceAt(id: string): { reason: string; ref?: Artifact } {
    if (this.deleted('evidence', id)) return { reason: 'DELETED' };
    const row = this.db.prepare('SELECT ref,expires FROM evidence WHERE id=? AND run=?').get(id, this.scope);
    if (!row) return { reason: 'MISSING' };
    if (Number(row.expires) <= this.now()) return { reason: 'EXPIRED' };
    return { reason: 'PRESENT', ref: JSON.parse(String(row.ref)) as Artifact };
  }
}
