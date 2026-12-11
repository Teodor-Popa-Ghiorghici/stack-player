/* B10: what the library screen changes. Info edits (kept by track id, so a rescan of a
   changed file keeps them), labels, facets for the genre/year/composer/label views, and
   file moves (move to folder, autosort). Every change returns what undo needs. */
import { mkdir, rename, copyFile, unlink, stat, readdir, rmdir } from 'node:fs/promises';
import { tx } from './db.js';
import { rebuildAggregates } from './write.js';
import { fold, sortKey } from '../../shared/library-model/fold.js';
import { albumKey, artistKey } from '../../shared/library-model/record.js';
import { toSlash, folderOf, nameOf, isUnder } from '../../shared/library-model/paths.js';

/** @typedef {import('./db.js').Db} Db */
/** @typedef {{title?: string, artist?: string, album?: string, albumArtist?: string, genre?: string, year?: number | null,
 *   trackNo?: number | null, discNo?: number | null, composer?: string}} InfoFields */
/** @typedef {{id: string, before: InfoFields, edit: string | null, raw: any[]}} EditUndo */
/** @typedef {{id: string, from: string, to: string}} Move */

const FIELDS = ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNo', 'discNo', 'composer'];
const COL = /** @type {Record<string, string>} */ ({ title: 'title', artist: 'artist', album: 'album', albumArtist: 'album_artist', genre: 'genre', year: 'year', trackNo: 'track_no', discNo: 'disc_no' });
const NUMERIC = new Set(['year', 'trackNo', 'discNo']);

/** @param {InfoFields} f @returns {InfoFields} only known fields, typed */
function clean(f) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const k of FIELDS) {
    if (!(k in f)) continue;
    const v = /** @type {any} */ (f)[k];
    if (NUMERIC.has(k)) out[k] = v === '' || v == null || !Number.isFinite(Number(v)) ? null : Math.trunc(Number(v));
    else out[k] = String(v ?? '').trim();
  }
  return out;
}

/** @param {Db} db @param {() => string[]} roots */
export function editor(db, roots) {
  const getRow = db.prepare('SELECT * FROM tracks WHERE id = ?');
  const getEdit = db.prepare('SELECT fields FROM edits WHERE track_id = ?');
  const putEdit = db.prepare('INSERT INTO edits (track_id, fields) VALUES (?, ?) ON CONFLICT(track_id) DO UPDATE SET fields = excluded.fields');
  const delEdit = db.prepare('DELETE FROM edits WHERE track_id = ?');
  const upd = db.prepare(`UPDATE tracks SET title = ?, artist = ?, album = ?, album_artist = ?, genre = ?, year = ?, track_no = ?, disc_no = ?,
    extra = ?, album_key = ?, artist_key = ?, sort_title = ?, sort_artist = ?, sort_album = ? WHERE id = ?`);
  const ftsDel = db.prepare('DELETE FROM search WHERE rowid = ?');
  const fts = db.prepare(`INSERT INTO search (rowid, text, kind, ref) VALUES (?, ?, 't', ?)`);

  /** The row's current values as fields. @param {any} r @returns {InfoFields} */
  const valuesOf = (r) => ({
    title: r.title, artist: r.artist, album: r.album, albumArtist: r.album_artist, genre: r.genre || '',
    year: r.year, trackNo: r.track_no, discNo: r.disc_no, composer: JSON.parse(r.extra || '{}').composer || '',
  });

  /** Writes fields onto a row, keys and search text included. Sort keys change only with
   * the field they sort (a genre edit keeps a SORTARTIST tag's order). An album artist that
   * the scanner took from the artist follows an artist edit.
   * @param {any} r @param {InfoFields} f */
  function apply(r, f) {
    const v = { ...valuesOf(r), ...f };
    if ('artist' in f && !('albumArtist' in f) && r.album_artist === r.artist) v.albumArtist = v.artist;
    const extra = { ...JSON.parse(r.extra || '{}') };
    if (v.composer) extra.composer = v.composer;
    else delete extra.composer;
    const albumArtist = v.albumArtist || v.artist || '';
    const title = v.title || nameOf(r.path);
    upd.run(title, v.artist || '', v.album || '', albumArtist, v.genre || null, v.year ?? null, v.trackNo ?? null,
      v.discNo ?? null, JSON.stringify(extra), albumKey(albumArtist, v.album || '', r.folder), artistKey(albumArtist),
      'title' in f ? sortKey(title) : r.sort_title,
      albumArtist !== r.album_artist ? sortKey(albumArtist) : r.sort_artist,
      'album' in f && v.album !== r.album ? sortKey(v.album || '') : r.sort_album, r.id);
    ftsDel.run(r.id);
    fts.run(r.id, fold([v.title, v.artist, v.album, albumArtist !== v.artist ? albumArtist : '', v.composer, nameOf(r.path)].filter(Boolean).join(' ')), String(r.id));
  }
  const restoreRaw = db.prepare('UPDATE tracks SET album_artist = ?, album_key = ?, artist_key = ?, sort_title = ?, sort_artist = ?, sort_album = ? WHERE id = ?');

  return {
    /** @param {string[]} ids @param {InfoFields} fields @returns {EditUndo[]} */
    edit(ids, fields) {
      const f = clean(fields);
      /** @type {EditUndo[]} */
      const undo = [];
      tx(db, () => {
        for (const id of ids) {
          const r = /** @type {any} */ (getRow.get(Number(id)));
          if (!r) continue;
          const prev = /** @type {any} */ (getEdit.get(r.id))?.fields ?? null;
          const all = valuesOf(r);
          undo.push({
            id: String(r.id), before: Object.fromEntries(Object.keys(f).map((k) => [k, /** @type {any} */ (all)[k]])), edit: prev,
            raw: [r.album_artist, r.album_key, r.artist_key, r.sort_title, r.sort_artist, r.sort_album],
          });
          putEdit.run(r.id, JSON.stringify({ ...JSON.parse(prev || '{}'), ...f }));
          apply(r, f);
        }
        rebuildAggregates(db, roots());
      });
      return undo;
    },
    /** @param {EditUndo[]} list */
    unedit(list) {
      tx(db, () => {
        for (const u of list) {
          const r = /** @type {any} */ (getRow.get(Number(u.id)));
          if (!r) continue;
          apply(r, clean(u.before));
          /* exactly as it was: keys and sort order from the tags, not recomputed */
          if (Array.isArray(u.raw) && u.raw.length === 6) restoreRaw.run(...u.raw, r.id);
          if (u.edit) putEdit.run(r.id, u.edit);
          else delEdit.run(r.id);
        }
        rebuildAggregates(db, roots());
      });
    },
    /** After a scan rewrote changed files from their tags: the user's edits win again. */
    reapply() {
      const rows = /** @type {{track_id: number, fields: string}[]} */ (db.prepare('SELECT track_id, fields FROM edits').all());
      if (!rows.length) return;
      tx(db, () => {
        for (const e of rows) {
          const r = getRow.get(e.track_id);
          if (r) apply(r, clean(JSON.parse(e.fields)));
        }
        rebuildAggregates(db, roots());
      });
    },
    /** @param {string[]} ids @param {string} name @param {boolean} on @returns {string[]} ids that changed */
    label(ids, name, on) {
      const n = String(name).trim().slice(0, 60);
      if (!n) return [];
      const st = on
        ? db.prepare('INSERT OR IGNORE INTO labels (track_id, label) VALUES (?, ?)')
        : db.prepare('DELETE FROM labels WHERE track_id = ? AND label = ?');
      return tx(db, () => ids.filter((id) => Number(st.run(Number(id), n).changes) > 0));
    },
    /** @param {'genre' | 'year' | 'composer' | 'label'} kind @returns {{key: string, name: string, trackCount: number}[]} */
    facets(kind) {
      const sql = {
        genre: `SELECT genre AS name, COUNT(*) AS n FROM tracks WHERE genre IS NOT NULL AND genre != '' GROUP BY genre ORDER BY lower(genre)`,
        year: `SELECT year AS name, COUNT(*) AS n FROM tracks WHERE year IS NOT NULL GROUP BY year ORDER BY year DESC`,
        composer: `SELECT json_extract(extra, '$.composer') AS name, COUNT(*) AS n FROM tracks WHERE name IS NOT NULL AND name != '' GROUP BY name ORDER BY lower(name)`,
        label: `SELECT label AS name, COUNT(*) AS n FROM labels GROUP BY label ORDER BY lower(label)`,
      }[kind];
      if (!sql) return [];
      return /** @type {any[]} */ (db.prepare(sql).all()).map((r) => ({ key: String(r.name), name: String(r.name), trackCount: r.n }));
    },
    /** @param {string} id @returns {string[]} */
    labelsOf: (id) => /** @type {any[]} */ (db.prepare('SELECT label FROM labels WHERE track_id = ? ORDER BY label').all(Number(id))).map((r) => r.label),
    /** @param {string} id @returns {InfoFields | null} */
    info(id) {
      const r = getRow.get(Number(id));
      return r ? valuesOf(r) : null;
    },
    /** Renames files and repoints their rows; stops at nothing, reports each failure.
     * @param {Move[]} moves @returns {Promise<{done: Move[], failed: {id: string, error: string}[]}>} */
    async moveFiles(moves) {
      /** @type {Move[]} */
      const done = [];
      /** @type {{id: string, error: string}[]} */
      const failed = [];
      const rs = roots();
      const setPath = db.prepare('UPDATE tracks SET path = ?, folder = ?, album_key = ? WHERE id = ?');
      for (const m of moves) {
        const r = /** @type {any} */ (getRow.get(Number(m.id)));
        const to = toSlash(m.to);
        const error = to.split('/').some((x) => x === '..' || x === '.') ? 'bad folder name' : !r ? 'no such track' : toSlash(r.path) !== toSlash(m.from) ? 'track moved since' : !rs.some((root) => isUnder(to, root)) ? 'outside the library folders' : '';
        if (error) {
          failed.push({ id: m.id, error });
          continue;
        }
        try {
          if (await stat(to).then(() => true, () => false)) throw new Error('a file with that name is already there');
          await mkdir(folderOf(to), { recursive: true });
          await rename(r.path, to).catch(async (/** @type {any} */ e) => {
            if (e?.code !== 'EXDEV') throw e;
            await copyFile(r.path, to);
            await unlink(r.path);
          });
          setPath.run(to, folderOf(to), r.album ? r.album_key : albumKey(r.album_artist, '', folderOf(to)), r.id);
          done.push({ id: m.id, from: r.path, to });
          await pruneEmpty(folderOf(r.path), rs);
        } catch (e) {
          failed.push({ id: m.id, error: String(/** @type {Error} */ (e)?.message || e) });
        }
      }
      if (done.length) tx(db, () => rebuildAggregates(db, rs));
      return { done, failed };
    },
  };
}

/** Removes folders a move left empty, up to (not including) the library root. @param {string} dir @param {string[]} roots */
async function pruneEmpty(dir, roots) {
  let d = toSlash(dir);
  while (roots.some((r) => isUnder(d, r) && toSlash(r) !== d)) {
    const left = await readdir(d).catch(() => null);
    if (!left || left.length) return;
    await rmdir(d).catch(() => {});
    d = folderOf(d);
  }
}
