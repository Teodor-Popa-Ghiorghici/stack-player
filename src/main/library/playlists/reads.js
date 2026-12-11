/* B16: what playlists, smart playlists and the listening log show. A smart playlist is
   evaluated on every read (one indexed query), so it is always as fresh as the last play
   or rating: "live" needs no bookkeeping. */
import { TRACK_SQL, toTrack } from '../queries.js';
import { toSql } from '../../../shared/smart-rules/translate.js';
import { months, yearSpan } from '../../../shared/playlists/listens.js';

/** @typedef {import('../db.js').Db} Db */
/** @typedef {import('../../../contracts/library.js').Track} Track */
/** @typedef {{offset?: number, limit?: number}} Paging */

const MAX_PAGE = 5000;
/** @param {Paging} [q] */
const paging = (q = {}) => ({ offset: Math.max(0, Math.trunc(q.offset || 0)), limit: Math.max(1, Math.min(Math.trunc(q.limit || 200), MAX_PAGE)) });

/** @param {Db} db @param {ReturnType<typeof import('./store.js').playlistStore>} store @param {() => number} now */
export function playlistReads(db, store, now) {
  const { cols, from } = TRACK_SQL;
  /* the rating and gain joins that follow "tracks t", for queries that start elsewhere */
  const joins = from.replace(/^tracks t\b/, '');

  /** @param {import('../../../shared/smart-rules/translate.js').SmartRules} rules @param {number} seed @param {Paging} q */
  function smartPage(rules, seed, q) {
    const s = toSql(rules, { now: now(), seed });
    const { offset, limit } = paging(q);
    const cap = s.limit ?? Infinity;
    const all = /** @type {any} */ (db.prepare(`SELECT COUNT(*) AS n FROM tracks t WHERE ${s.where}`).get(...s.args)).n;
    const total = Math.min(all, cap);
    const want = Math.max(0, Math.min(limit, total - offset));
    const items = want
      ? /** @type {any[]} */ (db.prepare(`SELECT ${cols} FROM ${from} WHERE ${s.where} ORDER BY ${s.order} LIMIT ? OFFSET ?`).all(...s.args, want, offset)).map(toTrack)
      : [];
    return { items, total, offset };
  }

  return {
    /** A playlist's or smart playlist's tracks, a page at a time. @param {string} id @param {Paging} [q]
     * @returns {{items: Track[], total: number, offset: number}} */
    tracks(id, q) {
      const r = store.get(id);
      if (!r) return { items: [], total: 0, offset: 0 };
      if (r.kind === 'smart') return smartPage(store.rules(id) || { match: 'all', rules: [] }, r.seed, q || {});
      if (r.kind !== 'list') return { items: [], total: 0, offset: 0 };
      const { offset, limit } = paging(q);
      const total = /** @type {any} */ (db.prepare('SELECT COUNT(*) AS n FROM playlist_items WHERE playlist_id = ?').get(r.id)).n;
      const items = /** @type {any[]} */ (db.prepare(`SELECT ${cols} FROM playlist_items i JOIN tracks t ON t.id = i.track_id ${joins}
        WHERE i.playlist_id = ? ORDER BY i.pos, i.id LIMIT ? OFFSET ?`).all(r.id, limit, offset)).map(toTrack);
      return { items, total, offset };
    },
    /** How many tracks rules select now: the builder's live count. @param {any} rules */
    preview: (rules) => smartPage(rules, 0, { limit: 1 }).total,
    /** The listening log, newest first. @param {Paging} [q] */
    history(q) {
      const { offset, limit } = paging(q);
      const total = /** @type {any} */ (db.prepare('SELECT COUNT(*) AS n FROM plays').get()).n;
      const items = /** @type {any[]} */ (db.prepare(`SELECT p.at AS played_at, ${cols} FROM plays p JOIN tracks t ON t.id = p.track_id ${joins}
        ORDER BY p.at DESC, p.id DESC LIMIT ? OFFSET ?`).all(limit, offset)).map((x) => ({ ...toTrack(x), playedAt: x.played_at }));
      return { items, total, offset };
    },
    /** Rows for the ListenBrainz export. @param {number} [year] all years when omitted */
    listens(year) {
      const span = year ? yearSpan(year) : { from: 0, to: 8.64e15 };
      return /** @type {any[]} */ (db.prepare(`SELECT p.at, p.ms, t.title, t.artist, t.album, t.duration, t.track_no AS trackNo, t.disc_no AS discNo
        FROM plays p JOIN tracks t ON t.id = p.track_id WHERE p.at >= ? AND p.at < ? ORDER BY p.at`).all(span.from, span.to));
    },
    /** The year in review, all from the local log. @param {number} year */
    review(year) {
      const { from: a, to: b } = yearSpan(year);
      /** @param {string} sql @param {any[]} args */
      const all = (sql, ...args) => /** @type {any[]} */ (db.prepare(sql).all(a, b, ...args));
      const one = (/** @type {string} */ sql) => /** @type {any} */ (db.prepare(sql).get(a, b));
      const W = 'FROM plays p JOIN tracks t ON t.id = p.track_id WHERE p.at >= ? AND p.at < ?';
      const tot = one(`SELECT COUNT(*) AS plays, COALESCE(SUM(p.ms), 0) AS ms, COUNT(DISTINCT p.track_id) AS tracks,
        COUNT(DISTINCT t.album_key) AS albums, COUNT(DISTINCT t.artist_key) AS artists ${W}`);
      const firsts = one(`SELECT COUNT(*) AS n FROM (SELECT p.track_id, MIN(p.at) AS first FROM plays p GROUP BY p.track_id) f
        WHERE f.first >= ? AND f.first < ?`).n;
      const local = "strftime('%m', p.at / 1000, 'unixepoch', 'localtime')";
      const day = one(`SELECT date(p.at / 1000, 'unixepoch', 'localtime') AS day, SUM(p.ms) AS ms, COUNT(*) AS plays ${W} GROUP BY day ORDER BY ms DESC, plays DESC LIMIT 1`);
      const years = /** @type {any[]} */ (db.prepare("SELECT DISTINCT CAST(strftime('%Y', at / 1000, 'unixepoch', 'localtime') AS INTEGER) AS y FROM plays ORDER BY y DESC").all()).map((r) => r.y);
      return {
        year, years, ...tot, firsts,
        busiest: day ? { day: day.day, ms: day.ms, plays: day.plays } : null,
        months: months(all(`SELECT CAST(${local} AS INTEGER) AS month, SUM(p.ms) AS ms, COUNT(*) AS plays ${W} GROUP BY month`)),
        artists: all(`SELECT t.album_artist AS name, t.artist_key AS id, COUNT(*) AS plays, SUM(p.ms) AS ms ${W} GROUP BY t.artist_key ORDER BY plays DESC, ms DESC LIMIT 10`),
        albums: all(`SELECT t.album AS name, t.album_artist AS artist, t.album_key AS id, MAX(t.cover_id) AS coverId, COUNT(*) AS plays, SUM(p.ms) AS ms ${W}
          GROUP BY t.album_key ORDER BY plays DESC, ms DESC LIMIT 10`),
        tracks: all(`SELECT t.id, t.title AS name, t.artist, COUNT(*) AS plays, SUM(p.ms) AS ms ${W} GROUP BY t.id ORDER BY plays DESC, ms DESC LIMIT 10`)
          .map((r) => ({ ...r, id: String(r.id) })),
        genres: all(`SELECT t.genre AS name, COUNT(*) AS plays ${W} AND t.genre IS NOT NULL AND t.genre != '' GROUP BY t.genre ORDER BY plays DESC LIMIT 5`),
      };
    },
  };
}
