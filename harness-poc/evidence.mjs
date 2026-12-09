import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { checkedFile, runPath, safeArtifact } from './storage.mjs';

export const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function readDatabase(path, name, query) {
  const file = checkedFile(path, name);
  if (!lstatSync(file).isFile()) throw new Error('MISSING_DB');
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false });
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
    return query(db);
  } finally {
    db.close();
  }
}

export function ledger(runtime, runId) {
  const path = runPath(runtime, runId);
  return readDatabase(path, 'run.sqlite', db => ({
    intentions: db.prepare('SELECT key,fingerprint,approval,invocation,consumed,recorded FROM intent LIMIT 3').all(),
    effects: db.prepare('SELECT key,value,receipt,process FROM effects LIMIT 3').all(),
    crashPoints: db.prepare('SELECT name FROM shots LIMIT 5').all().map(item => item.name),
    crashPids: db.prepare('SELECT pid,launcher FROM shots ORDER BY name LIMIT 5').all(),
  }));
}

export function corroborate(runtime, runId) {
  const path = runPath(runtime, runId);
  const checkpoints = readDatabase(path, 'checkpoints.sqlite', db => db.prepare(
    'SELECT checkpoint_id FROM checkpoints WHERE thread_id=? LIMIT 40',
  ).all(runId).map(item => item.checkpoint_id));
  const receiptFiles = readdirSync(path).filter(file => file.endsWith('.receipt.json')).sort();
  if (receiptFiles.length > 3 || checkpoints.length >= 40) throw new Error('EVIDENCE_LIMIT');
  const receipts = receiptFiles.map(file => {
    const raw = readFileSync(safeArtifact(path, file));
    const parsed = JSON.parse(raw.toString('utf8'));
    const files = parsed.artifacts.map(artifact => {
      const data = readFileSync(safeArtifact(path, artifact.id + '.data', 8192));
      return { id: artifact.id, bytes: data.length, sha256: hash(data),
        output: parsed.executionStatus === 'COMPLETED' ? JSON.parse(data.toString('utf8')) : null };
    });
    return { file, sha256: hash(raw), parsed, files };
  });
  return { ...ledger(runtime, runId), checkpoints, receipts };
}

export function paths(runtime, runId) {
  return { path: runPath(runtime, runId), scope: join('test-results', 'harness-poc', runtime, runId) };
}
