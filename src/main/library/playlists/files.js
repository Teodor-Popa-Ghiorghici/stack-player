/* B16: playlist files in and out (.m3u8, .m3u) and the listening log's export. Paths in a
   written playlist are relative to its folder (src/shared/playlists/m3u8.js). Entries are
   matched to the library by path; on Windows paths compare without case, as the system does. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parse, build } from '../../../shared/playlists/m3u8.js';
import { toListenBrainz } from '../../../shared/playlists/listens.js';
import { folderOf, stem } from '../../../shared/library-model/paths.js';

/** @typedef {import('../db.js').Db} Db */

/** Text of a playlist file: UTF-8, or Windows-1252 for an old .m3u that is not UTF-8.
 * @param {Uint8Array} bytes */
export function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** @param {string} file @param {string[]} exts */
const withExt = (file, exts) => (exts.some((e) => file.toLowerCase().endsWith(e)) ? file : `${file}${exts[0]}`);

/**
 * @param {Db} db
 * @param {ReturnType<typeof import('./store.js').playlistStore>} store
 * @param {ReturnType<typeof import('./reads.js').playlistReads>} reads
 */
export function playlistFiles(db, store, reads) {
  const exact = db.prepare('SELECT id FROM tracks WHERE path = ?');
  const loose = db.prepare('SELECT id FROM tracks WHERE path = ? COLLATE NOCASE');
  /** @param {string} p @returns {number | null} */
  const find = (p) => /** @type {any} */ (exact.get(p))?.id ?? (/^[A-Za-z]:\//.test(p) || p.startsWith('//') ? /** @type {any} */ (loose.get(p))?.id ?? null : null);

  return {
    /** Reads a playlist file into a new playlist. Entries not in the library are counted
     * and listed (the first 20), never invented.
     * @param {string} file @param {string | null} [parent] folder id
     * @returns {Promise<{id: string, name: string, matched: number, missing: number, missingPaths: string[]}>} */
    async importFile(file, parent = null) {
      if (!/\.m3u8?$/i.test(file)) throw new Error('not a playlist file');
      const { entries, name } = parse(decode(await readFile(file)), folderOf(file));
      /** @type {string[]} */
      const ids = [];
      /** @type {string[]} */
      const missing = [];
      for (const e of entries) {
        const id = find(e.path);
        if (id != null) ids.push(String(id));
        else missing.push(e.path);
      }
      const title = name || stem(file);
      const id = store.create({ kind: 'list', name: title, parent, tracks: ids });
      return { id, name: title, matched: ids.length, missing: missing.length, missingPaths: missing.slice(0, 20) };
    },
    /** Writes a playlist or smart playlist as .m3u8 (UTF-8, paths relative to the file).
     * @param {string} id @param {string} file @returns {Promise<{file: string, count: number}>} */
    async exportFile(id, file) {
      const r = store.get(id);
      if (!r || r.kind === 'folder') throw new Error('not a playlist');
      const out = withExt(file, ['.m3u8', '.m3u']);
      /** @type {import('../../../contracts/library.js').Track[]} */
      const tracks = [];
      for (let off = 0; ; off += 5000) {
        const p = reads.tracks(id, { offset: off, limit: 5000 });
        tracks.push(...p.items);
        if (!p.items.length || tracks.length >= p.total) break;
      }
      const text = build(tracks.map((t) => ({ path: t.path, title: t.title, artist: t.artist, duration: t.duration })), folderOf(out), { name: r.name });
      await mkdir(folderOf(out), { recursive: true });
      await writeFile(out, text, 'utf8');
      return { file: out, count: tracks.length };
    },
    /** The listening log as a ListenBrainz import file. @param {string} file @param {number} [year]
     * @returns {Promise<{file: string, count: number}>} */
    async exportListens(file, year) {
      const out = withExt(file, ['.json']);
      const rows = reads.listens(year);
      await writeFile(out, JSON.stringify(toListenBrainz(rows), null, 1), 'utf8');
      return { file: out, count: rows.length };
    },
  };
}
