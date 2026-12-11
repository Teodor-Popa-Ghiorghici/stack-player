/* Read side of the library contract (src/contracts/library.js) over library.db. Every
   list is paged; search uses the trigram index for words of 3+ characters. */
import { queryWords } from '../../shared/library-model/fold.js';

/** @typedef {import('./db.js').Db} Db */
/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../contracts/library.js').Album} Album */
/** @typedef {import('../../contracts/library.js').Artist} Artist */
/** @typedef {import('../../contracts/library.js').Folder} Folder */
/** @typedef {import('../../contracts/library.js').Query} Query */

export const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 5000;

const ORDER = /** @type {Record<string, string>} */ ({
  title: 't.sort_title, t.id',
  artist: 't.sort_artist, t.sort_album, t.album_key, t.disc_no, t.track_no, t.sort_title',
  album: 't.sort_album, t.album_key, t.disc_no, t.track_no, t.sort_title',
  year: 't.year, t.sort_artist, t.sort_album, t.disc_no, t.track_no',
  added: 't.added, t.id',
  duration: 't.duration, t.id',
  /* B10: most played first when desc */
  plays: '(SELECT COUNT(*) FROM plays p WHERE p.track_id = t.id), t.id',
});

const TRACK_COLS = `t.id, t.album_key, t.path, t.title, t.artist, t.album, t.album_artist, t.track_no, t.disc_no,
  t.year, t.genre, t.duration, t.codec, t.sample_rate, t.bit_depth, t.channels, t.cover_id,
  r.stars, g.track_gain, g.track_peak, g.album_gain, g.album_peak`;
const TRACK_FROM = `tracks t LEFT JOIN ratings r ON r.track_id = t.id LEFT JOIN replaygain g ON g.track_id = t.id`;

/** @param {any} r @returns {Track} */
export function toTrack(r) {
  /** @type {Track} */
  const t = { id: String(r.id), path: r.path, title: r.title, artist: r.artist, album: r.album, duration: r.duration };
  if (r.album_artist && r.album_artist !== r.artist) t.albumArtist = r.album_artist;
  /* B10: the album a track is in, for the album editor */
  if (r.album_key) t.albumId = r.album_key;
  if (r.track_no != null) t.trackNo = r.track_no;
  if (r.disc_no != null) t.discNo = r.disc_no;
  if (r.year != null) t.year = r.year;
  if (r.genre) t.genre = r.genre;
  if (r.codec) t.codec = r.codec;
  if (r.sample_rate) t.sampleRate = r.sample_rate;
  if (r.bit_depth) t.bitDepth = r.bit_depth;
  if (r.channels) t.channels = r.channels;
  if (r.cover_id) t.coverId = r.cover_id;
  if (r.stars != null) t.rating = r.stars;
  if (r.track_gain != null || r.album_gain != null)
    t.gain = Object.fromEntries(
      Object.entries({ trackGain: r.track_gain, trackPeak: r.track_peak, albumGain: r.album_gain, albumPeak: r.album_peak }).filter(([, v]) => v != null),
    );
  return t;
}
/** @param {any} r @returns {Album} */
const toAlbum = (r) => ({
  id: r.key, title: r.title, artist: r.artist, trackCount: r.track_count, duration: r.duration,
  ...(r.year != null ? { year: r.year } : {}), ...(r.cover_id ? { coverId: r.cover_id } : {}),
});
/** @param {any} r @returns {Artist} */
const toArtist = (r) => ({ id: r.key, name: r.name, albumCount: r.album_count, trackCount: r.track_count });

/** @param {Query} q */
function paging(q) {
  return { offset: Math.max(0, q.offset || 0), limit: Math.max(1, Math.min(q.limit || DEFAULT_LIMIT, MAX_LIMIT)) };
}

/** @param {Db} db */
export function reader(db) {
  /** @type {Map<string, import('node:sqlite').StatementSync>} */
  const cache = new Map();
  /** @param {string} sql */
  const st = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = db.prepare(sql)));
    return s;
  };
  /** @param {string} sql @param {any[]} args */
  const all = (sql, ...args) => /** @type {any[]} */ (st(sql).all(...args));
  /** @param {string} sql @param {any[]} args */
  const one = (sql, ...args) => /** @type {any} */ (st(sql).get(...args));

  return {
    /** @param {Query} [q] */
    tracks(q = {}) {
      const { offset, limit } = paging(q);
      const where = [];
      const args = [];
      if (q.albumId) where.push('t.album_key = ?'), args.push(q.albumId);
      if (q.artistId) where.push('t.artist_key = ?'), args.push(q.artistId);
      if (q.folder)
        where.push('(t.folder = ? OR (t.folder >= ? AND t.folder < ?))'), args.push(q.folder, q.folder + '/', q.folder + '0');
      /* B10: the genre, year, composer and label views, favourites */
      if (q.genre != null) where.push('t.genre = ?'), args.push(q.genre);
      if (q.year != null) where.push('t.year = ?'), args.push(Number(q.year));
      if (q.composer != null) where.push("json_extract(t.extra, '$.composer') = ?"), args.push(q.composer);
      if (q.label != null) where.push('t.id IN (SELECT track_id FROM labels WHERE label = ?)'), args.push(q.label);
      if (q.minRating != null) where.push('t.id IN (SELECT track_id FROM ratings WHERE stars >= ?)'), args.push(Number(q.minRating));
      const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const order = `${ORDER[q.sort || 'artist'] || ORDER.artist}`.split(', ').map((c) => `${c}${q.desc ? ' DESC' : ''}`).join(', ');
      const items = all(`SELECT ${TRACK_COLS} FROM ${TRACK_FROM} ${w} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, limit, offset).map(toTrack);
      const total = one(`SELECT COUNT(*) AS n FROM tracks t ${w}`, ...args).n;
      return { items, total, offset };
    },
    /** @param {Query} [q] */
    albums(q = {}) {
      const { offset, limit } = paging(q);
      const w = q.artistId ? 'WHERE artist_key = ?' : '';
      const a = q.artistId ? [q.artistId] : [];
      const order = q.sort === 'year' ? 'year, sort' : q.sort === 'added' ? 'rowid' : 'sort';
      const items = all(`SELECT * FROM albums ${w} ORDER BY ${order}${q.desc ? ' DESC' : ''} LIMIT ? OFFSET ?`, ...a, limit, offset).map(toAlbum);
      return { items, total: one(`SELECT COUNT(*) AS n FROM albums ${w}`, ...a).n, offset };
    },
    /** @param {Query} [q] */
    artists(q = {}) {
      const { offset, limit } = paging(q);
      const items = all(`SELECT * FROM artists ORDER BY sort${q.desc ? ' DESC' : ''} LIMIT ? OFFSET ?`, limit, offset).map(toArtist);
      return { items, total: one('SELECT COUNT(*) AS n FROM artists').n, offset };
    },
    /** @param {string} [path] @returns {Folder[]} */
    folders(path) {
      const rows = path ? all('SELECT path, name FROM folders WHERE parent = ? ORDER BY name', path) : all('SELECT path, name FROM folders WHERE parent IS NULL ORDER BY name');
      return rows.map((r) => ({
        path: r.path,
        name: r.name,
        trackCount: one('SELECT COUNT(*) AS n FROM tracks WHERE folder = ? OR (folder >= ? AND folder < ?)', r.path, r.path + '/', r.path + '0').n,
        children: one('SELECT COUNT(*) AS n FROM folders WHERE parent = ?', r.path).n,
      }));
    },
    /** @param {string} id */
    track(id) {
      const r = one(`SELECT ${TRACK_COLS} FROM ${TRACK_FROM} WHERE t.id = ?`, Number(id));
      return r ? toTrack(r) : null;
    },
    /** @param {string} text @param {number} [limit] */
    search(text, limit = 50) {
      const words = queryWords(text);
      if (!words.length) return { tracks: [], albums: [], artists: [] };
      const long = words.filter((w) => [...w].length >= 3);
      const short = words.filter((w) => [...w].length < 3);
      const conds = [];
      const args = [];
      if (long.length) conds.push('search MATCH ?'), args.push(long.map((w) => `"${w.replace(/"/g, '""')}"`).join(' AND '));
      for (const w of short) conds.push(`text LIKE ? ESCAPE '\\'`), args.push(`%${w.replace(/[\\%_]/g, (m) => '\\' + m)}%`);
      const n = Math.max(1, Math.min(limit, 500));
      /** @param {string} kind */
      const refs = (kind) => all(`SELECT ref FROM search WHERE ${conds.join(' AND ')} AND kind = ? LIMIT ?`, ...args, kind, n).map((r) => r.ref);
      const tIds = refs('t').map(Number);
      const tracks = tIds.length ? all(`SELECT ${TRACK_COLS} FROM ${TRACK_FROM} WHERE t.id IN (${tIds.map(() => '?').join(',')}) ORDER BY t.sort_artist, t.sort_album, t.disc_no, t.track_no`, ...tIds).map(toTrack) : [];
      const alKeys = refs('al');
      const albums = alKeys.length ? all(`SELECT * FROM albums WHERE key IN (${alKeys.map(() => '?').join(',')}) ORDER BY sort`, ...alKeys).map(toAlbum) : [];
      const arKeys = refs('ar');
      const artists = arKeys.length ? all(`SELECT * FROM artists WHERE key IN (${arKeys.map(() => '?').join(',')}) ORDER BY sort`, ...arKeys).map(toArtist) : [];
      return { tracks, albums, artists };
    },
  };
}

/* B16: the track columns and joins, for playlists, smart playlists and history */
export const TRACK_SQL = { cols: TRACK_COLS, from: TRACK_FROM };
