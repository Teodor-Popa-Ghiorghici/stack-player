/* B16: the playlist methods the library service adds (service.js spreads them in;
   methods.js lists them). Changes emit 'playlists' ({tracks: true} when plays or ratings
   changed), not 'changed': open lists and smart playlists redraw, but the face's shelf,
   which reloads every track on 'changed', is left alone. */
import { playlistStore } from './store.js';
import { playlistReads } from './reads.js';
import { playlistFiles } from './files.js';
export { PLAYLIST_METHODS } from './methods.js';

/** @typedef {import('../db.js').Db} Db */

/** @param {Db} db @param {{emit?: (event: any, data: any) => void, now?: () => number}} [o] */
export function playlistMethods(db, o = {}) {
  const now = o.now || Date.now;
  const emit = o.emit || (() => {});
  const store = playlistStore(db);
  const reads = playlistReads(db, store, now);
  const files = playlistFiles(db, store, reads);
  /** @template T @param {T} r @param {boolean} [tracks] did tracks' data change (plays, ratings) */
  const changed = (r, tracks = false) => (emit('playlists', { tracks }), r);

  return {
    plList: store.rows,
    /** @param {Parameters<typeof store.create>[0]} spec */
    plCreate: (spec) => changed(store.create(spec)),
    /** @param {string} id @param {string} name */
    plRename: (id, name) => changed(store.rename(id, name)),
    /** @param {string} id @param {string | null} parent @param {string | null} [before] */
    plMove: (id, parent, before) => changed(store.move(id, parent, before)),
    /** @param {string} id @param {{parent: string | null, pos: number}} at */
    plPlace: (id, at) => changed(store.place(id, at)),
    /** @param {string} id */
    plDelete: (id) => changed(store.remove(id)),
    /** @param {import('./store.js').Snapshot} s */
    plRestore: (s) => changed(store.restore(s)),
    /** @param {string} id @param {string[]} tracks @param {number} [at] */
    plAdd: (id, tracks, at) => changed(store.add(id, tracks, at)),
    /** @param {string} id @param {number[]} indexes */
    plRemoveAt: (id, indexes) => changed(store.removeAt(id, indexes)),
    /** @param {string} id @param {number[]} indexes @param {number} to */
    plReorder: (id, indexes, to) => changed(store.reorder(id, indexes, to)),
    /** @param {string} id @param {string[]} tracks */
    plSetItems: (id, tracks) => changed(store.setItems(id, tracks)),
    plItems: store.itemIds,
    plTracks: reads.tracks,
    plRules: store.rules,
    /** @param {string} id @param {any} rules */
    plSetRules: (id, rules) => changed(store.setRules(id, rules)),
    /** @param {string} id */
    plReseed: (id) => changed(store.reseed(id)),
    plPreview: reads.preview,
    /** @param {string} file @param {string | null} [parent] */
    plImport: async (file, parent) => changed(await files.importFile(file, parent)),
    plExport: files.exportFile,
    /** A play for the listening log, once it counts (src/shared/playlists/timers.js).
     * @param {string} id @param {number} ms @returns {number} the play's id, for logPlayMs */
    logPlay(id, ms) {
      const r = db.prepare('INSERT INTO plays (track_id, at, ms) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM tracks WHERE id = ?)').run(Number(id), now(), Math.max(0, Math.round(ms)), Number(id));
      return changed(Number(r.changes) ? Number(r.lastInsertRowid) : 0, true);
    },
    /** How long the play really lasted, once the track is left. @param {number} play @param {number} ms */
    logPlayMs(play, ms) {
      db.prepare('UPDATE plays SET ms = MAX(ms, ?) WHERE id = ?').run(Math.max(0, Math.round(ms)), Number(play));
    },
    history: reads.history,
    review: reads.review,
    /** @param {string} file @param {number} [year] */
    exportListens: files.exportListens,
    /** Ratings in half stars, 0 (none) to 5. @param {string[]} ids @param {number} stars
     * @returns {[string, number | null][]} each track's rating before, for undo */
    setRating(ids, stars) {
      const s = Math.max(0, Math.min(5, Math.round(Number(stars) * 2) / 2));
      const get = db.prepare('SELECT stars FROM ratings WHERE track_id = ?');
      const put = db.prepare('INSERT INTO ratings (track_id, stars, at) VALUES (?, ?, ?) ON CONFLICT(track_id) DO UPDATE SET stars = excluded.stars, at = excluded.at');
      const del = db.prepare('DELETE FROM ratings WHERE track_id = ?');
      /** @type {[string, number | null][]} */
      const before = [];
      db.exec('BEGIN');
      try {
        for (const id of ids) {
          before.push([String(id), /** @type {any} */ (get.get(Number(id)))?.stars ?? null]);
          if (s > 0) put.run(Number(id), s, now());
          else del.run(Number(id));
        }
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      return changed(before, true);
    },
    /** @param {string} id @returns {number | null} */
    resumeGet: (id) => /** @type {any} */ (db.prepare('SELECT pos FROM resume WHERE track_id = ?').get(Number(id)))?.pos ?? null,
    /** @param {string} id @param {number | null} pos null forgets it */
    resumeSet(id, pos) {
      if (pos == null || !(pos > 0)) db.prepare('DELETE FROM resume WHERE track_id = ?').run(Number(id));
      else db.prepare('INSERT INTO resume (track_id, pos, at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM tracks WHERE id = ?) ON CONFLICT(track_id) DO UPDATE SET pos = excluded.pos, at = excluded.at').run(Number(id), pos, now(), Number(id));
    },
  };
}
