import { cpSync, lstatSync, mkdtempSync, rmdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonical } from '../foundation/typescript/json.ts';
import { nodeCheckpointer } from './checkpoints.mjs';
import { checkedFile, runPath } from './storage.mjs';
import { hash } from './evidence.mjs';

const ownRead = fileURLToPath(new URL('./checkpoint_reader.py', import.meta.url));
const validId = /^[a-f0-9-]{36}$/;
const shape = (id, parent, record) => ({
  id, parent, revision: record?.revision ?? null, version: record?.schemaVersion ?? null,
  stateSha256: record ? hash(canonical(record)) : null,
});

export async function decodeProof(runtime, runId, ids) {
  if (!ids.length || ids.length > 30 || ids.some(id => !validId.test(id))) throw new Error('CHECKPOINT_PROOF_SCOPE');
  const source = checkedFile(runPath(runtime, runId), 'checkpoints.sqlite');
  const dir = mkdtempSync(join(tmpdir(), 'harness-checkpoints-'));
  const db = join(dir, 'store.sqlite');
  try {
    if (lstatSync(source).size > 8_000_000) throw new Error('CHECKPOINT_PROOF_LIMIT');
    cpSync(source, db, { errorOnExist: true, force: false });
    try {
      if (lstatSync(source + '-wal').size !== 0) throw new Error('LIVE_CHECKPOINT_JOURNAL');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (runtime === 'python') {
      const data = execFileSync(process.env.HARNESS_PYTHON ?? 'python', ['-B', ownRead, db, runId, ...ids], {
        encoding: 'utf8', timeout: 10000, maxBuffer: 1048576, windowsHide: true,
      });
      return JSON.parse(data).map(row => shape(row.id, row.parent, row.record));
    }
    const reader = nodeCheckpointer(db);
    try {
      return await Promise.all(ids.map(async id => {
        const row = await reader.getTuple({ configurable: { thread_id: runId, checkpoint_id: id } });
        if (!row) throw new Error('CHECKPOINT_NOT_FOUND');
        return shape(id, row.parentConfig?.configurable?.checkpoint_id ?? null, row.checkpoint.channel_values.record);
      }));
    } finally {
      reader.db.close();
    }
  } finally {
    for (const name of ['store.sqlite', 'store.sqlite-shm', 'store.sqlite-wal', 'store.sqlite-journal']) {
      rmSync(join(dir, name), { force: true });
    }
    rmdirSync(dir);
  }
}
