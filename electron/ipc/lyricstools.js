/* Lyrics tools (B15): save reviewed lyrics, read a folder of .lrc files for the import,
   which songs miss synced lyrics, and the clipboard (the page's own clipboard API is
   denied with every other permission, docs/decisions/004). Main reads an .lrc for the
   import only when a scan in this run listed it. */
import { ipcMain, clipboard } from 'electron';
import { join } from 'node:path';
import { userData } from '../paths.js';
import { ORIGIN } from '../resolve.js';
import { saveLyrics } from '../../src/main/lyrics-tools/save.js';
import { scanFolder, scanFiles } from '../../src/main/lyrics-tools/scan.js';
import { syncedFlags } from '../../src/main/lyrics-tools/missing.js';
import { readLrc } from '../../src/main/lyrics/find.js';
import { log } from '../log.js';

const storeDir = () => join(userData(), 'lyrics');
/** @type {Set<string>} */
const scanned = new Set();

/** @param {unknown} v @returns {v is string} */
const str = (v) => typeof v === 'string' && v.length > 0 && v.length < 4096;
/** @param {unknown} v */
const opt = (v) => (typeof v === 'string' ? v.slice(0, 1000) : undefined);
/** @param {Electron.IpcMainInvokeEvent} e */
const fromApp = (e) => {
  if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw new Error('only for the app page');
};

export function registerLyricsToolsIpc() {
  ipcMain.handle('stack:lyricstools:save', async (e, /** @type {any} */ r) => {
    fromApp(e);
    if (!r || !str(r.audio) || typeof r.lrc !== 'string' || r.lrc.length > 1024 * 1024) throw new Error('bad save');
    const out = await saveLyrics(
      { audio: r.audio, where: r.where === 'store' ? 'store' : 'music', lrc: r.lrc, artist: opt(r.artist), title: opt(r.title) },
      { storeDir: storeDir() },
    );
    log('info', 'ipc:lyricstools', 'saved', { file: out.file, where: out.where, moved: out.moved });
    return out;
  });
  ipcMain.handle('stack:lyricstools:scan', async (e, /** @type {any} */ q) => {
    fromApp(e);
    const r = str(q?.folder)
      ? await scanFolder(q.folder)
      : { files: await scanFiles((Array.isArray(q?.files) ? q.files : []).filter(str).filter((/** @type {string} */ p) => /\.lrc$/i.test(p)).slice(0, 5000)), capped: false };
    for (const f of r.files) scanned.add(f.path);
    log('info', 'ipc:lyricstools', 'scanned', { files: r.files.length, capped: r.capped });
    return r;
  });
  ipcMain.handle('stack:lyricstools:read', async (e, /** @type {unknown} */ file) => {
    fromApp(e);
    if (!str(file) || !scanned.has(file)) throw new Error('unknown lyrics file');
    return readLrc(file);
  });
  ipcMain.handle('stack:lyricstools:synced', async (e, /** @type {any} */ list) => {
    fromApp(e);
    const tracks = (Array.isArray(list) ? list : []).slice(0, 5000).map((/** @type {any} */ t) => ({
      path: str(t?.path) ? t.path : '',
      artist: opt(t?.artist),
      title: opt(t?.title),
      duration: Number.isFinite(t?.duration) ? t.duration : undefined,
    }));
    return syncedFlags(tracks.filter((/** @type {any} */ t) => t.path), { storeDir: storeDir() }).then((flags) => {
      /* a track without a path keeps its place as "not synced" */
      let k = 0;
      return tracks.map((/** @type {any} */ t) => (t.path ? flags[k++] : false));
    });
  });
  ipcMain.handle('stack:lyricstools:copy', async (e, /** @type {unknown} */ text) => {
    fromApp(e);
    if (typeof text !== 'string' || text.length > 2 * 1024 * 1024) throw new Error('bad text');
    await clipboard.writeText(text);
  });
  ipcMain.handle('stack:lyricstools:paste', async (e) => {
    fromApp(e);
    return String(await clipboard.readText()).slice(0, 4 * 1024 * 1024);
  });
}
