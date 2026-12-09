import { DatabaseSync } from 'node:sqlite';
import { SqliteSaver } from '@langchain/langgraph-checkpoint-sqlite';
import { transaction } from './storage.mjs';

export function nodeCheckpointer(path) {
  const db = new DatabaseSync(path, { allowExtension: false, enableForeignKeyConstraints: true });
  db.exec('PRAGMA busy_timeout=2000; PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL;');
  return new SqliteSaver({
    prepare: sql => {
      const statement = db.prepare(sql);
      const bindings = args => args.map(value => value ?? null);
      return {
        all: (...args) => statement.all(...bindings(args)),
        get: (...args) => statement.get(...bindings(args)),
        run: (...args) => statement.run(...bindings(args)),
      };
    },
    exec: sql => db.exec(sql),
    pragma: value => {
      if (value !== 'journal_mode=WAL') throw new Error('CHECKPOINT_PRAGMA');
      return db.exec('PRAGMA journal_mode=WAL');
    },
    transaction: action => (...args) => transaction(db, () => action(...args)),
    close: () => db.close(),
  });
}
