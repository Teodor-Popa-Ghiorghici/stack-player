/* Lyrics (B13): find a track's lyrics and save its offset. Main writes only an .lrc that a
   find returned in this run (a renderer bug cannot rewrite any other file), or the store. */
import { ipcMain } from 'electron';
import { join } from 'node:path';
import { userData } from '../paths.js';
import { findLyrics } from '../../src/main/lyrics/find.js';
import { saveOffset } from '../../src/main/lyrics/offset.js';
import { log } from '../log.js';

const storeDir = () => join(userData(), 'lyrics');
/** @type {Set<string>} */
const found = new Set();

/** @param {unknown} v @returns {v is string} */
const str = (v) => typeof v === 'string' && v.length > 0 && v.length < 4096;

export function registerLyricsIpc() {
  ipcMain.handle('stack:lyrics:find', async (_e, /** @type {any} */ t) => {
    if (!t || !str(t.path)) return { source: 'none' };
    const ref = {
      path: t.path,
      artist: typeof t.artist === 'string' ? t.artist : undefined,
      title: typeof t.title === 'string' ? t.title : undefined,
      duration: Number.isFinite(t.duration) ? t.duration : undefined,
    };
    const r = await findLyrics(ref, { storeDir: storeDir() });
    if (r.file) found.add(r.file);
    log('debug', 'ipc:lyrics', 'found', { source: r.source, file: r.file });
    return r;
  });
  ipcMain.handle('stack:lyrics:offset', async (_e, /** @type {any} */ p) => {
    if (!p || !str(p.path) || !Number.isFinite(p.ms) || Math.abs(p.ms) > 600000) throw new Error('bad offset');
    if (p.file !== undefined && !(str(p.file) && found.has(p.file))) throw new Error('unknown lyrics file');
    await saveOffset({ storeDir: storeDir(), file: p.file, path: p.path, ms: p.ms });
    log('debug', 'ipc:lyrics', 'offset saved', { ms: p.ms, file: p.file });
  });
}
