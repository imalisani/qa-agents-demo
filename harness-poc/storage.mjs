import { constants, existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { knownRun } from './protocol.mjs';

const repo = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const base = join(repo, 'test-results', 'harness-poc');
export const runtimes = ['typescript', 'python'];

function intendedDirectory(path) {
  if (!lstatSync(path).isDirectory() || realpathSync(path) !== path) throw new Error('UNSAFE_DIRECTORY');
}
function make(path) {
  try {
    mkdirSync(path, { mode: 0o700 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  intendedDirectory(path);
}
export function runPath(runtime, runId, create = false) {
  if (!runtimes.includes(runtime) || !knownRun(runId)) throw new Error('INVALID_RUN');
  const path = join(base, runtime, runId);
  if (create) {
    for (const parent of [join(repo, 'test-results'), base, join(base, runtime)]) make(parent);
    mkdirSync(path, { mode: 0o700 });
  }
  intendedDirectory(path);
  return path;
}
export function checkedFile(path, name) {
  if (!['checkpoints.sqlite', 'run.sqlite'].includes(name)) throw new Error('INVALID_STORE');
  const file = join(path, name);
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try {
      const stat = lstatSync(file + suffix);
      if (!stat.isFile() || stat.nlink !== 1) throw new Error('UNSAFE_STORE');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return file;
}

function live(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    return true;
  }
}

export function openRun(path) {
  const db = new DatabaseSync(checkedFile(path, 'run.sqlite'), {
    enableForeignKeyConstraints: true,
    allowExtension: false,
  });
  db.exec(`
    PRAGMA trusted_schema=OFF;
    PRAGMA synchronous=FULL;
    PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), pid INTEGER NOT NULL, command TEXT NOT NULL, decision TEXT, commitSha TEXT NOT NULL, dirty INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS control (id INTEGER PRIMARY KEY CHECK(id=1), next TEXT NOT NULL, stateHash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS steps (revision INTEGER PRIMARY KEY, node TEXT NOT NULL,
      inputHash TEXT NOT NULL, result TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, grant TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS shots (name TEXT PRIMARY KEY, pid INTEGER NOT NULL, launcher INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS intent (key TEXT PRIMARY KEY, fingerprint TEXT NOT NULL,
      approval TEXT NOT NULL UNIQUE, invocation TEXT NOT NULL UNIQUE, consumed TEXT NOT NULL, recorded INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS effects (key TEXT PRIMARY KEY REFERENCES intent(key), value INTEGER NOT NULL,
      receipt TEXT NOT NULL UNIQUE, process INTEGER NOT NULL);
  `);
  return db;
}

export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function claim(db, pid, { command, decision }, provenance) {
  if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff || !live(pid)) throw new Error('PID_INVALID');
  return transaction(db, () => {
    const last = db.prepare('SELECT pid FROM owner WHERE id=1').get();
    if (last && live(last.pid)) throw new Error('RUN_BUSY');
    db.prepare('INSERT OR REPLACE INTO owner VALUES (1,?,?,?,?,?)').run(pid, command,
      decision ? JSON.stringify(decision) : null, provenance.commit, Number(provenance.workingTreeDirty));
  });
}
export function release(db, pid) {
  db.prepare('DELETE FROM owner WHERE id=1 AND pid=?').run(pid);
}

export function readEffect(db, key) {
  return db.prepare('SELECT value,receipt,process FROM effects WHERE key=?').get(key);
}

export function safeArtifact(path, name, size = 65536) {
  if (!/^[a-f0-9-]{36}\.(?:data|receipt\.json)$/.test(name)) throw new Error('ARTIFACT_NAME');
  const full = join(path, name);
  if (!existsSync(full)) throw new Error('ARTIFACT_MISSING');
  const stat = lstatSync(full);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > size || (stat.mode & constants.S_IFMT) !== constants.S_IFREG) {
    throw new Error('UNSAFE_ARTIFACT');
  }
  return full;
}
