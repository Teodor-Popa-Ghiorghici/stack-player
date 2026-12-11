/* Opens library.db with node:sqlite (docs/decisions/005) and brings it to the latest
   schema. One connection per process; the library service owns it. */
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './schema.js';

/** @typedef {import('node:sqlite').DatabaseSync} Db */

/** @param {string} file path, or ':memory:' @returns {Db} */
export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA temp_store = MEMORY;');
  /* a 64 MB page cache and rarer checkpoints keep a big scan's index pages in memory
     instead of rewriting them to disk batch after batch (slow on Windows) */
  db.exec('PRAGMA cache_size = -65536; PRAGMA wal_autocheckpoint = 8000;');
  migrate(db);
  return db;
}

/** @param {Db} db */
export function migrate(db) {
  const row = /** @type {{user_version: number}} */ (db.prepare('PRAGMA user_version').get());
  const from = row.user_version;
  if (from > MIGRATIONS.length) throw new Error(`library.db is version ${from}, newer than this app (${MIGRATIONS.length})`);
  for (let v = from; v < MIGRATIONS.length; v++) {
    tx(db, () => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return { from, to: MIGRATIONS.length };
}

/** @template T @param {Db} db @param {() => T} fn @returns {T} */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
