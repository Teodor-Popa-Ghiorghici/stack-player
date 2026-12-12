/* B26 looks: the community themes folder (<userData>/themes-community, watched: drop a
   .stacktheme or a classic .wsz skin in and it appears) and the .wsz import dialog. A .wsz
   is read here with Node's zlib; only its colour files are used, turned into a .stacktheme
   that the theme install path validates like any other. */
import { ipcMain, dialog, BrowserWindow } from 'electron';
import { join, basename, extname } from 'node:path';
import { mkdirSync, readdirSync, readFileSync, statSync, watch } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { userData } from '../paths.js';
import { ORIGIN } from '../resolve.js';
import { log } from '../log.js';
import { readZip } from '../../src/shared/theme/zip.js';
import { packTheme, PACK_LIMITS } from '../../src/shared/theme/pack.js';
import { readPledit, readViscolor, skinTheme } from '../../src/shared/looks/wsz.js';

const dir = () => join(userData(), 'themes-community');
const enc = new TextEncoder();
const dec = new TextDecoder();

/** A .stacktheme's bytes from a .wsz skin's colours. @param {Uint8Array} bytes @param {string} name */
export function wszToTheme(bytes, name) {
  const entries = readZip(bytes, { inflate: (raw, size) => new Uint8Array(inflateRawSync(raw, { maxOutputLength: Math.max(1, size) })), maxEntries: 200, maxTotal: 32 * 1024 * 1024 });
  const find = (/** @type {string} */ f) => entries.find((e) => basename(e.name).toLowerCase() === f);
  const pl = find('pledit.txt'), vc = find('viscolor.txt'); // prettier-ignore
  if (!pl && !vc) throw new Error('no colour files in this skin');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 34) || 'skin';
  const th = skinTheme({ name, pledit: pl ? readPledit(dec.decode(pl.bytes)) : {}, vis: vc ? readViscolor(dec.decode(vc.bytes)) : [] }, `wsz-${slug}`);
  return packTheme(enc.encode(JSON.stringify(th, null, 2)));
}

/** @param {string} path */
function themeBytes(path) {
  if (statSync(path).size > PACK_LIMITS.file * 4) throw new Error('too large');
  const b = new Uint8Array(readFileSync(path));
  return /\.wsz$/i.test(path) ? wszToTheme(b, basename(path, extname(path))) : b;
}

/** @param {Electron.IpcMainInvokeEvent} e */
function fromApp(e) {
  if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw new Error('looks are only for the app page');
  return BrowserWindow.fromWebContents(e.sender);
}

export function registerLooksIpc() {
  /** @type {import('node:fs').FSWatcher | null} */
  let watcher = null;
  /** @type {Map<string, number>} name -> mtime sent */
  const sent = new Map();
  /** @param {Electron.WebContents} to */
  const sweep = (to) => {
    for (const n of readdirSync(dir())) {
      if (!/\.(stacktheme|wsz)$/i.test(n)) continue;
      const p = join(dir(), n);
      try {
        const m = statSync(p).mtimeMs;
        if (sent.get(n) === m) continue;
        sent.set(n, m);
        to.send('stack:looks:found', { name: n, bytes: themeBytes(p) });
      } catch (err) {
        log('warn', 'ipc:looks', 'community file refused', { name: n, error: String(err) });
      }
    }
  };
  ipcMain.handle('stack:looks:community', (e) => {
    fromApp(e);
    mkdirSync(dir(), { recursive: true });
    const to = e.sender;
    if (!watcher) {
      /** @type {ReturnType<typeof setTimeout> | null} */
      let t = null;
      watcher = watch(dir(), () => {
        if (t) clearTimeout(t);
        t = setTimeout(() => !to.isDestroyed() && sweep(to), 400);
      });
      to.once('destroyed', () => (watcher?.close(), (watcher = null)));
    }
    setTimeout(() => !to.isDestroyed() && sweep(to), 0);
    return dir();
  });
  ipcMain.handle('stack:looks:wsz-dialog', async (e, label) => {
    const win = fromApp(e);
    const opts = /** @type {Electron.OpenDialogOptions} */ ({ properties: ['openFile'], filters: [{ name: String(label || '.wsz').slice(0, 80), extensions: ['wsz'] }] });
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths[0]) return null;
    return themeBytes(r.filePaths[0]);
  });
  /* tests: a skin's bytes straight in */
  ipcMain.handle('stack:looks:wsz-bytes', (e, bytes, name) => (fromApp(e), wszToTheme(new Uint8Array(bytes), String(name || 'skin'))));
}
