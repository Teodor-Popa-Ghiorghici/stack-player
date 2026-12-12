/* Writes scan results. Callers batch many records into one transaction (tx in db.js);
   statements are prepared once per connection. */
import { sortKey, fold } from '../../shared/library-model/fold.js';
import { folderChain, folderOf, nameOf } from '../../shared/library-model/paths.js';

/** @typedef {import('./db.js').Db} Db */
/** @typedef {import('../../shared/library-model/record.js').TrackRecord} TrackRecord */

const COLS = `path, folder, size, mtime, fingerprint, title, artist, album, album_artist, album_key,
  artist_key, track_no, disc_no, year, genre, duration, codec, container, lossless, sample_rate,
  bit_depth, channels, bitrate, cover_id, extra, sort_title, sort_artist, sort_album, updated`;
const SET = COLS.split(',').map((c) => `${c.trim()} = excluded.${c.trim()}`).join(', ');

/** @param {Db} db */
export function writer(db) {
  const n = COLS.split(',').length;
  const ins = db.prepare(
    `INSERT INTO tracks (${COLS}, added) VALUES (${Array(n + 1).fill('?').join(', ')})
     ON CONFLICT(path) DO UPDATE SET ${SET} RETURNING id`,
  );
  const upd = db.prepare(`UPDATE tracks SET (${COLS}) = (${Array(n).fill('?').join(', ')}) WHERE id = ?`);
  const gain = db.prepare(
    `INSERT INTO replaygain (track_id, track_gain, track_peak, album_gain, album_peak) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(track_id) DO UPDATE SET track_gain = excluded.track_gain, track_peak = excluded.track_peak,
     album_gain = excluded.album_gain, album_peak = excluded.album_peak, source = 'tags'`, /* B12: tags found later replace a measured row */
  );
  const noGain = db.prepare(`DELETE FROM replaygain WHERE track_id = ? AND source = 'tags'`);
  const lyrDel = db.prepare(`DELETE FROM lyrics_refs WHERE track_id = ? AND kind IN ('embedded', 'embedded-synced')`);
  const lyr = db.prepare(`INSERT INTO lyrics_refs (track_id, kind, ref) VALUES (?, ?, ?)`);
  /* track rows use rowid = track id; album/artist rows use negative rowids */
  const ftsDel = db.prepare(`DELETE FROM search WHERE rowid = ?`);
  const fts = db.prepare(`INSERT INTO search (rowid, text, kind, ref) VALUES (?, ?, 't', ?)`);
  const del = db.prepare(`DELETE FROM tracks WHERE id = ?`);

  /** @param {TrackRecord} r @param {string | null} coverId @param {number} now */
  const values = (r, coverId, now) => {
    const t = r.tech;
    const extra = Object.fromEntries(Object.entries({ ...r.extra, gapless: t.gapless }).filter(([, v]) => v != null));
    return [
      r.path, r.folder, r.size, r.mtime, r.fingerprint, r.title, r.artist, r.album, r.albumArtist,
      r.albumKey, r.artistKey, num(r.extra.trackNo), num(r.extra.discNo), num(r.extra.year),
      str(r.extra.genre), t.duration || 0, t.codec, t.container, t.lossless ? 1 : 0,
      t.sampleRate ?? null, t.bitDepth ?? null, t.channels ?? null, t.bitrate ?? null, coverId,
      JSON.stringify(extra), sortKey(str(r.extra.sortTitle) || r.title),
      sortKey(str(r.extra.sortAlbumArtist) || str(r.extra.sortArtist) || r.albumArtist),
      sortKey(str(r.extra.sortAlbum) || r.album), now,
    ];
  };

  /** @param {number} id @param {TrackRecord} r */
  function sidecars(id, r) {
    const g = r.gain;
    if (g.trackGain != null || g.albumGain != null)
      gain.run(id, g.trackGain ?? null, g.trackPeak ?? null, g.albumGain ?? null, g.albumPeak ?? null);
    else noGain.run(id);
    lyrDel.run(id);
    if (r.lyrics.text) lyr.run(id, 'embedded', r.lyrics.text);
    if (r.lyrics.synced) lyr.run(id, 'embedded-synced', JSON.stringify(r.lyrics.synced));
    ftsDel.run(id);
    fts.run(id, r.search, String(id));
  }

  return {
    /** @param {TrackRecord} r @param {string | null} coverId @param {number} now @returns {number} id */
    upsert(r, coverId, now) {
      const row = /** @type {{id: number}} */ (ins.get(...values(r, coverId, now), now));
      sidecars(row.id, r);
      return row.id;
    },
    /** Same row, new path: plays, ratings and the id stay. */
    /** @param {number} id @param {TrackRecord} r @param {string | null} coverId @param {number} now */
    move(id, r, coverId, now) {
      upd.run(...values(r, coverId, now), id);
      sidecars(id, r);
    },
    /** @param {number} id */
    remove(id) {
      ftsDel.run(id);
      del.run(id);
    },
  };
}

/** @param {unknown} v */
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** @param {unknown} v */
const str = (v) => (typeof v === 'string' ? v : '');

/**
 * Rebuilds albums, artists, folders and their search rows from tracks. Cheap enough to
 * run after every scan batch commit (tens of ms for 20,000 tracks).
 * @param {Db} db @param {string[]} roots
 */
export function rebuildAggregates(db, roots) {
  db.exec(`
    DELETE FROM albums;
    INSERT INTO albums (key, title, artist, artist_key, year, track_count, duration, cover_id, sort)
      SELECT album_key, MAX(album), MAX(album_artist), MAX(artist_key), MAX(year), COUNT(*), SUM(duration),
             MAX(cover_id), MAX(sort_artist) || char(0) || MAX(sort_album)
      FROM tracks GROUP BY album_key;
    UPDATE tracks SET cover_id = (SELECT cover_id FROM album_extras e WHERE e.key = tracks.album_key)
      WHERE album_key IN (SELECT key FROM album_extras WHERE cover_id IS NOT NULL);
    UPDATE albums SET cover_id = (SELECT cover_id FROM album_extras e WHERE e.key = albums.key)
      WHERE key IN (SELECT key FROM album_extras WHERE cover_id IS NOT NULL);
    DELETE FROM artists;
    INSERT INTO artists (key, name, album_count, track_count, sort)
      SELECT artist_key, MAX(album_artist), COUNT(DISTINCT album_key), COUNT(*), MAX(sort_artist)
      FROM tracks GROUP BY artist_key;
    DELETE FROM search WHERE rowid < 0;
  `);
  const fts = db.prepare(`INSERT INTO search (rowid, text, kind, ref) VALUES (?, ?, ?, ?)`);
  let row = 0;
  for (const a of /** @type {{key: string, title: string, artist: string}[]} */ (db.prepare('SELECT key, title, artist FROM albums').all()))
    if (a.title) fts.run(--row, fold(`${a.title} ${a.artist}`), 'al', a.key);
  for (const a of /** @type {{key: string, name: string}[]} */ (db.prepare('SELECT key, name FROM artists').all()))
    if (a.name) fts.run(--row, fold(a.name), 'ar', a.key);
  rebuildFolders(db, roots);
}

/** @param {Db} db @param {string[]} roots */
function rebuildFolders(db, roots) {
  const covers = new Map(
    /** @type {{path: string, cover_id: string}[]} */ (db.prepare('SELECT path, cover_id FROM folders WHERE cover_id IS NOT NULL').all()).map((r) => [r.path, r.cover_id]),
  );
  db.exec('DELETE FROM folders');
  const ins = db.prepare('INSERT OR IGNORE INTO folders (path, parent, name, root, cover_id) VALUES (?, ?, ?, ?, ?)');
  const dirs = /** @type {{folder: string}[]} */ (db.prepare('SELECT DISTINCT folder FROM tracks').all());
  for (const { folder } of dirs) {
    const root = roots.find((r) => folderChain(folder, r).length);
    if (!root) continue;
    for (const p of folderChain(folder, root))
      ins.run(p, p === root ? null : folderOf(p), p === root ? p : nameOf(p), root, covers.get(p) ?? null);
  }
}
