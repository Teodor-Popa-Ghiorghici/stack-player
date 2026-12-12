/* B26: library tools over library.db: the duplicate finder, albums without covers and a
   cover chosen from the album's folders, liner notes per album, and "on this day". The
   chosen cover and the notes live in album_extras (migration 5), so a rescan keeps them
   (write.js rebuildAggregates lays the chosen cover back over the scanned one). */
import { readdir, readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { toTrack, TRACK_SQL } from '../queries.js';
import { storeCover } from '../read-file.js';
import { sniffImage } from '../../../shared/tags/apev2.js';
import { findDupes } from '../../../shared/library-tools/dupes.js';
import { onThisDay } from '../../../shared/library-tools/onthisday.js';
import { cleanNotes } from '../../../shared/library-tools/notes.js';
export { TOOL_METHODS } from './methods.js';

/** @typedef {import('../db.js').Db} Db */
const IMAGES = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);

/** @param {Db} db @param {{coverDir: string, emit?: (e: any, d: any) => void, now?: () => number}} o */
export function toolMethods(db, o) {
  const emit = o.emit || (() => {});
  const now = o.now || Date.now;
  /** @param {string} key */
  const folders = (key) => /** @type {{folder: string}[]} */ (db.prepare('SELECT DISTINCT folder FROM tracks WHERE album_key = ?').all(key)).map((r) => r.folder);
  /** @param {number[]} ids */
  const tracksById = (ids) => {
    if (!ids.length) return new Map();
    const rows = db.prepare(`SELECT ${TRACK_SQL.cols} FROM ${TRACK_SQL.from} WHERE t.id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    return new Map(rows.map((r) => [String(/** @type {any} */ (r).id), toTrack(r)]));
  };

  return {
    /** Groups of copies of one song, the copy to keep first. */
    toolDupes() {
      const rows = /** @type {any[]} */ (db.prepare('SELECT id, path, title, artist, duration, codec, sample_rate, bit_depth, bitrate, lossless, added FROM tracks').all());
      const groups = findDupes(rows.map((r) => ({
        id: String(r.id), path: r.path, title: r.title, artist: r.artist, duration: r.duration, codec: r.codec ?? undefined,
        sampleRate: r.sample_rate ?? undefined, bitDepth: r.bit_depth ?? undefined, bitrate: r.bitrate ?? undefined,
        lossless: r.lossless == null ? undefined : !!r.lossless, added: r.added,
      })));
      const full = tracksById(groups.flatMap((g) => g.tracks.map((t) => Number(t.id))));
      return groups.map((g) => ({ key: g.key, best: g.best, tracks: g.tracks.map((t) => full.get(t.id)).filter(Boolean) }));
    },
    /** Albums with no cover at all. */
    toolNoCovers() {
      return /** @type {any[]} */ (db.prepare('SELECT key, title, artist, track_count FROM albums WHERE cover_id IS NULL ORDER BY sort').all())
        .map((r) => ({ id: r.key, title: r.title, artist: r.artist, trackCount: r.track_count, duration: 0 }));
    },
    /** Images in the album's folders and the folder above each (Scans/, Artwork/ live there too). @param {string} key */
    async toolCoverChoices(key) {
      /** @type {{path: string, name: string}[]} */
      const out = [];
      const seen = new Set();
      for (const f of folders(key)) {
        for (const dir of [f, ...(await subdirs(f))]) {
          if (seen.has(dir)) continue;
          seen.add(dir);
          const names = await readdir(dir).catch(() => /** @type {string[]} */ ([]));
          for (const n of names.sort()) if (IMAGES.has(extname(n).toLowerCase())) out.push({ path: join(dir, n), name: dir === f ? n : `${dir.slice(f.length + 1)}/${n}` });
        }
      }
      return out;
    },
    /** @param {string} key @param {string} path one of toolCoverChoices(key) */
    async toolSetCover(key, path) {
      const ok = (await this.toolCoverChoices(key)).some((c) => c.path === path);
      if (!ok) throw new Error('that image is not in the album folder');
      const data = new Uint8Array(await readFile(path));
      const mime = sniffImage(data);
      if (!mime) throw new Error('not an image');
      const c = await storeCover(o.coverDir, data, mime);
      db.prepare('INSERT OR IGNORE INTO covers (id, mime, file, source) VALUES (?, ?, ?, ?)').run(c.id, c.mime, c.file, 'folder');
      db.prepare('INSERT INTO album_extras (key, cover_id, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET cover_id = excluded.cover_id, updated = excluded.updated').run(key, c.id, now());
      db.prepare('UPDATE tracks SET cover_id = ? WHERE album_key = ?').run(c.id, key);
      db.prepare('UPDATE albums SET cover_id = ? WHERE key = ?').run(c.id, key);
      emit('changed', { added: 0, removed: 0, updated: 1 });
      return c.id;
    },
    /** @param {string} key */
    toolNotes: (key) => /** @type {any} */ (db.prepare('SELECT notes FROM album_extras WHERE key = ?').get(key))?.notes ?? '',
    /** @param {string} key @param {string} text */
    toolSetNotes(key, text) {
      const t = cleanNotes(text);
      db.prepare('INSERT INTO album_extras (key, notes, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET notes = excluded.notes, updated = excluded.updated').run(key, t, now());
      return t;
    },
    /** Albums first played `years` ago today. @param {number} [years] */
    toolOnThisDay(years = 1) {
      const firsts = /** @type {{album: string, first: number}[]} */ (db.prepare('SELECT t.album_key AS album, MIN(p.at) AS first FROM plays p JOIN tracks t ON t.id = p.track_id GROUP BY t.album_key').all());
      const hits = onThisDay(firsts, now(), years);
      const get = db.prepare('SELECT key, title, artist, year, track_count, duration, cover_id FROM albums WHERE key = ?');
      return hits.map((h) => /** @type {any} */ (get.get(h.album))).filter(Boolean).map((r) => ({
        id: r.key, title: r.title, artist: r.artist, trackCount: r.track_count, duration: r.duration,
        ...(r.year != null ? { year: r.year } : {}), ...(r.cover_id ? { coverId: r.cover_id } : {}),
      }));
    },
  };
}

/** @param {string} dir */
async function subdirs(dir) {
  const ents = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return ents.filter((e) => e.isDirectory() && /^(scans?|artwork|covers?|images?)$/i.test(e.name)).map((e) => join(dir, e.name));
}
