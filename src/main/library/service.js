/* The library service: owns library.db, the scan pool and the watcher. Runs in an
   Electron utility process (utility.js) so scans and queries never block the window;
   plain Node can run it too (tests, tools). */
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { openDb, tx } from './db.js';
import { reader } from './queries.js';
import { scan } from './scanner.js';
import { createPool } from './pool.js';
import { createWatcher } from './watch.js';
import { rebuildAggregates } from './write.js';
import { editor } from './edits.js';
import { toSlash, isUnder } from '../../shared/library-model/paths.js';
import { playlistMethods } from './playlists/index.js';
import { toolMethods } from './tools/index.js';
import { tagMethods } from './tag-write/index.js';
import { analysisMethods } from './analysis/index.js';
import { loudnessMethods } from './scan-r128/index.js';

/** @typedef {(event: 'changed' | 'scan' | 'playlists' | 'loudness', data: any) => void} Emit */

/**
 * @param {{dir: string, emit?: Emit, workers?: number, watchDelay?: number, log?: (lvl: string, msg: string, data?: object) => void, ffmpeg?: string}} o
 *   dir holds library.db and covers/; ffmpeg: the decoder for the loudness scan (B12)
 */
export function createLibraryService(o) {
  mkdirSync(o.dir, { recursive: true });
  const db = openDb(join(o.dir, 'library.db'));
  const coverDir = join(o.dir, 'covers');
  const q = reader(db);
  const emit = o.emit || (() => {});
  const log = o.log || (() => {});
  /** @type {ReturnType<typeof createPool> | null} */
  let pool = null;
  /** @type {Promise<import('./scanner.js').ScanSummary | null>} */
  let running = Promise.resolve(null);
  let watching = false;
  let stop = false;
  /** @type {Set<string>} */
  const pending = new Set();
  const watcher = createWatcher((root) => void queueScan([root]), o.watchDelay);
  /* B10: info edits, labels, facets, file moves */
  const ed = editor(db, () => rootList());
  /* B12: the background loudness scan waits for a library scan to finish */
  const r128 = loudnessMethods(db, { ffmpeg: o.ffmpeg, emit: /** @type {any} */ (emit), log, busy: () => running });
  /* B10: albums and artists appear while a long scan runs, not only at its end */
  let lastAgg = Date.now();
  const onBatch = () => {
    if (Date.now() - lastAgg < 2000) return;
    tx(db, () => rebuildAggregates(db, rootList()));
    lastAgg = Date.now();
    emit('changed', { added: 0, removed: 0, updated: 0 });
  };

  const rootList = () => /** @type {{path: string}[]} */ (db.prepare('SELECT path FROM roots ORDER BY path').all()).map((r) => r.path);

  /** @param {string[]} roots */
  function queueScan(roots) {
    for (const r of roots) pending.add(r);
    running = running.catch(() => null).then(async () => {
      const todo = [...pending].filter((r) => rootList().includes(r));
      pending.clear();
      if (!todo.length) return null;
      stop = false;
      lastAgg = 0;
      pool ??= createPool(coverDir, o.workers);
      let sum;
      try {
        sum = await scan({
          db, pool, coverDir, roots: todo, allRoots: rootList(),
          onProgress: (p) => emit('scan', p),
          onBatch,
          shouldStop: () => stop,
        });
        if (sum.updated || sum.moved) ed.reapply();
      } catch (e) {
        log('error', 'scan failed', { err: String(/** @type {Error} */ (e)?.stack || e) });
        return null;
      }
      const { failures, ...counts } = sum;
      log('info', 'scan', { roots: todo.length, workers: pool.size(), ...counts });
      for (const f of failures) log('warn', 'unreadable file', f);
      for (const r of sum.offline) log('warn', 'library folder unreachable; kept as is', { root: r });
      if (sum.added || sum.removed || sum.updated || sum.moved)
        emit('changed', { added: sum.added, removed: sum.removed, updated: sum.updated + sum.moved });
      return sum;
    });
    return running;
  }

  return {
    roots: rootList,
    /** @param {string} path */
    addRoot(path) {
      const p = toSlash(path);
      if (rootList().some((r) => isUnder(p, r))) return rootList();
      tx(db, () => {
        /* a new root that contains old ones absorbs them */
        for (const r of rootList()) if (isUnder(r, p)) db.prepare('DELETE FROM roots WHERE path = ?').run(r);
        db.prepare('INSERT INTO roots (path, added) VALUES (?, ?)').run(p, Date.now());
      });
      watcher.set(watching ? rootList() : []);
      return rootList();
    },
    /** @param {string} path */
    removeRoot(path) {
      const p = toSlash(path);
      tx(db, () => {
        db.prepare('DELETE FROM roots WHERE path = ?').run(p);
        const ids = /** @type {{id: number, path: string}[]} */ (db.prepare('SELECT id, path FROM tracks').all()).filter((t) => isUnder(t.path, p));
        const del = db.prepare('DELETE FROM tracks WHERE id = ?');
        const fts = db.prepare('DELETE FROM search WHERE rowid = ?');
        for (const t of ids) fts.run(t.id), del.run(t.id);
        rebuildAggregates(db, rootList());
      });
      watcher.set(watching ? rootList() : []);
      emit('changed', { added: 0, removed: 1, updated: 0 });
      return rootList();
    },
    /** @param {string[]} [roots] all roots when omitted */
    scan: (roots) => queueScan(roots ? roots.map(toSlash) : rootList()),
    stopScan() {
      stop = true;
    },
    /** @param {boolean} on */
    watch(on) {
      watching = on;
      watcher.set(on ? rootList() : []);
    },
    tracks: q.tracks,
    albums: q.albums,
    artists: q.artists,
    folders: q.folders,
    track: q.track,
    search: q.search,
    /** @param {string} id @returns {{file: string, mime: string} | null} */
    coverFile: (id) => /** @type {any} */ (db.prepare('SELECT file, mime FROM covers WHERE id = ?').get(id)) ?? null,
    /** @param {string} id @param {number} stars */
    rate(id, stars) {
      const s = Math.max(0, Math.min(5, Math.round(stars)));
      db.prepare('INSERT INTO ratings (track_id, stars, at) VALUES (?, ?, ?) ON CONFLICT(track_id) DO UPDATE SET stars = excluded.stars, at = excluded.at').run(Number(id), s, Date.now());
    },
    /** @param {string} id @param {number} ms */
    played(id, ms) {
      db.prepare('INSERT INTO plays (track_id, at, ms) VALUES (?, ?, ?)').run(Number(id), Date.now(), Math.max(0, Math.round(ms)));
    },
    /** @param {string} id */
    stats(id) {
      const p = /** @type {any} */ (db.prepare('SELECT COUNT(*) AS n, MAX(at) AS last FROM plays WHERE track_id = ?').get(Number(id)));
      const r = /** @type {any} */ (db.prepare('SELECT stars FROM ratings WHERE track_id = ?').get(Number(id)));
      return { plays: p.n, lastPlayed: p.last ?? null, rating: r?.stars ?? null };
    },
    /** @param {string[]} ids @param {import('./edits.js').InfoFields} f */
    edit(ids, f) {
      const r = ed.edit(ids, f);
      emit('changed', { added: 0, removed: 0, updated: r.length });
      return r;
    },
    /** @param {import('./edits.js').EditUndo[]} list */
    unedit(list) {
      ed.unedit(list);
      emit('changed', { added: 0, removed: 0, updated: list.length });
    },
    /** @param {string[]} ids @param {string} name @param {boolean} on */
    label(ids, name, on) {
      const r = ed.label(ids, name, on);
      emit('changed', { added: 0, removed: 0, updated: r.length });
      return r;
    },
    facets: ed.facets,
    labelsOf: ed.labelsOf,
    info: ed.info,
    /** @param {import('./edits.js').Move[]} moves */
    async moveFiles(moves) {
      const r = await ed.moveFiles(moves);
      if (r.done.length) emit('changed', { added: 0, removed: 0, updated: r.done.length });
      return r;
    },
    /* B16: playlists, smart playlists, ratings in halves, the listening log, resume points */
    ...playlistMethods(db, { emit }),
    /* B12: loudness scan (r128Scan, r128Stop, r128Status, r128Write) */
    ...r128,
    /* B26: duplicates, covers, liner notes, on this day */
    ...toolMethods(db, { coverDir, emit }),
    /* B26: the batch tag editor (real tags into FLAC and MP3, with undo); a scan reads them back */
    ...tagMethods(db, { dir: o.dir, rescan: () => queueScan(rootList()) }),
    /* B26: DR, loudness, true peak and the fake-lossless check, on the user's press */
    ...analysisMethods(db, { dir: o.dir, ffmpeg: o.ffmpeg }),
    idle: () => running,
    async close() {
      stop = true;
      await r128.r128Close();
      watcher.close();
      await running.catch(() => {});
      await pool?.close();
      db.close();
    },
  };
}
