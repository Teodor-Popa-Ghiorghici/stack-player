/* One scan: walk the roots, skip unchanged files (size + mtime), read the rest in the
   worker pool, write in batches, pair moved files with their old rows, drop the rest.
   Committing per batch makes a scan resumable: an interrupted one restarts where the
   unchanged-file check says it stopped. */
import { readFile, stat } from 'node:fs/promises';
import { walk } from './walk.js';
import { tx } from './db.js';
import { writer, rebuildAggregates } from './write.js';
import { storeCover } from './read-file.js';
import { planScan, matchMoves } from '../../shared/library-model/moves.js';
import { isUnder } from '../../shared/library-model/paths.js';
import { sniffImage } from '../../shared/tags/apev2.js';

/** @typedef {import('./db.js').Db} Db */
/** @typedef {import('./read-file.js').ReadResult} ReadResult */
/** @typedef {import('../../shared/library-model/moves.js').Known} Known */
/** @typedef {{done: number, total: number, phase: 'walk' | 'read' | 'finish', stopped?: boolean}} Progress */
/** @typedef {{added: number, updated: number, moved: number, removed: number, unchanged: number, failed: number, ms: number, walkMs: number, writeMs: number,
 *   failures: {path: string, error: string}[], offline: string[]}} ScanSummary */

export const BATCH = 128;

/**
 * @param {{db: Db, pool: ReturnType<typeof import('./pool.js').createPool>, coverDir: string,
 *   roots: string[], allRoots: string[], onProgress?: (p: Progress) => void, onBatch?: () => void,
 *   shouldStop?: () => boolean}} o
 * @returns {Promise<ScanSummary>}
 */
export async function scan(o) {
  const t0 = Date.now();
  const { db } = o;
  const w = writer(db);
  /** @type {{path: string, size: number, mtime: number}[]} */
  const seen = [];
  /** @type {Map<string, string>} */
  const images = new Map();
  const tWalk = Date.now();
  /* an unreachable root (unplugged drive, unmounted share) is skipped, never emptied:
     removing its tracks would also drop their plays and ratings */
  const reachable = [];
  for (const r of o.roots) if (await stat(r).then((s) => s.isDirectory(), () => false)) reachable.push(r);
  const offline = o.roots.filter((r) => !reachable.includes(r));
  for (const r of reachable) {
    const found = await walk(r, { shouldStop: o.shouldStop });
    seen.push(...found.files);
    for (const [k, v] of found.images) images.set(k, v);
  }
  o.onProgress?.({ done: 0, total: seen.length, phase: 'walk' });
  const known = /** @type {Known[]} */ (db.prepare('SELECT id, path, size, mtime, fingerprint FROM tracks').all()).filter((k) =>
    reachable.some((r) => isUnder(k.path, r)),
  );
  const plan = planScan(known, seen);
  const walkMs = Date.now() - tWalk;
  let writeMs = 0;
  const knownPaths = new Set(known.map((k) => k.path));
  let missing = plan.missing;
  const sum = { added: 0, updated: 0, moved: 0, removed: 0, unchanged: plan.unchanged.length, failed: 0, ms: 0 };
  /** @type {{path: string, error: string}[]} */
  const failures = [];
  const total = plan.toRead.length;
  const folderCovers = new Map();
  const insCover = db.prepare('INSERT OR IGNORE INTO covers (id, mime, file, source) VALUES (?, ?, ?, ?)');
  const setFolderCover = db.prepare('UPDATE folders SET cover_id = ? WHERE path = ?');

  /** @param {string} folder @returns {Promise<string | null>} */
  async function folderCover(folder) {
    if (folderCovers.has(folder)) return folderCovers.get(folder);
    const img = images.get(folder);
    /** @type {string | null} */
    let id = null;
    if (img) {
      try {
        const data = new Uint8Array(await readFile(img));
        const c = await storeCover(o.coverDir, data, sniffImage(data));
        insCover.run(c.id, c.mime, c.file, 'folder');
        id = c.id;
      } catch {
        id = null;
      }
    }
    folderCovers.set(folder, id);
    return id;
  }

  /* reads run ahead of writes: up to pool-size batches in flight */
  const batches = [];
  for (let i = 0; i < total; i += BATCH) batches.push(plan.toRead.slice(i, i + BATCH));
  let done = 0;
  const inflight = new Map();
  const ahead = Math.max(2, o.pool.size() * 2);
  for (let i = 0; i < batches.length && !o.shouldStop?.(); i++) {
    for (let j = i; j < Math.min(batches.length, i + ahead); j++) if (!inflight.has(j)) inflight.set(j, o.pool.run(batches[j]));
    /** @type {ReadResult[]} */
    const results = await inflight.get(i);
    inflight.delete(i);
    const covers = [];
    for (const r of results) covers.push(r.record ? (r.cover?.id ?? (await folderCover(r.record.folder))) : null);
    const now = Date.now();
    const tW = Date.now();
    tx(db, () => {
      const fresh = [];
      results.forEach((r, k) => {
        if (!r.record) {
          sum.failed++;
          if (failures.length < 20) failures.push({ path: batches[i][k].path, error: r.error || 'unreadable' });
          return;
        }
        if (r.cover) insCover.run(r.cover.id, r.cover.mime, r.cover.file, 'embedded');
        if (knownPaths.has(r.record.path)) w.upsert(r.record, covers[k], now), sum.updated++;
        else fresh.push({ ...r.record, coverId: covers[k] });
      });
      const m = matchMoves(missing, fresh);
      for (const mv of m.moves) w.move(mv.id, mv.to, mv.to.coverId, now), sum.moved++;
      for (const a of m.added) w.upsert(a, a.coverId, now), sum.added++;
      const moved = new Set(m.moves.map((x) => x.id));
      missing = missing.filter((x) => !moved.has(x.id));
    });
    writeMs += Date.now() - tW;
    done += results.length;
    o.onProgress?.({ done, total, phase: 'read' });
    o.onBatch?.();
  }
  if (o.shouldStop?.()) {
    o.onProgress?.({ done, total, phase: 'finish', stopped: true });
    return { ...sum, ms: Date.now() - t0, walkMs, writeMs, failures, offline };
  }
  tx(db, () => {
    for (const m of missing) w.remove(m.id), sum.removed++;
    rebuildAggregates(db, o.allRoots);
    for (const [folder, id] of folderCovers) if (id) setFolderCover.run(id, folder);
    if (reachable.length)
      db.prepare('UPDATE roots SET scanned = ? WHERE path IN (' + reachable.map(() => '?').join(',') + ')').run(Date.now(), ...reachable);
  });
  o.onProgress?.({ done, total, phase: 'finish' });
  return { ...sum, ms: Date.now() - t0, walkMs, writeMs, failures, offline };
}
