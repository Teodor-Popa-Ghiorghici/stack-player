/* Themes (B18): the user's own themes live in <userData>/themes/<id>.stacktheme. Every
   file that comes in (a drop, Open with, the import dialog) is unpacked and validated
   here, with Node's zlib, before the page sees a byte of it; the page gets theme.json's
   text and the pictures, never a path to run. Starter themes are served from themes/. */
import { ipcMain, dialog, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { userData, ROOT } from '../paths.js';
import { ORIGIN } from '../resolve.js';
import { log } from '../log.js';
import { unpackTheme, packTheme, PACK_LIMITS } from '../../src/shared/theme/pack.js';

const dir = () => join(userData(), 'themes');
const fileOf = (/** @type {string} */ id) => join(dir(), `${id}.stacktheme`);
const enc = new TextEncoder();
const dec = new TextDecoder();
/** @param {Uint8Array} raw @param {number} size */
const inflate = (raw, size) => new Uint8Array(inflateRawSync(raw, { maxOutputLength: Math.max(1, size) }));

/** @returns {string[]} */
function starterIds() {
  try { return JSON.parse(readFileSync(join(ROOT, 'themes', 'index.json'), 'utf8')).themes; } catch { return []; }
}

/** @param {Uint8Array} bytes */
function unpack(bytes) {
  const r = unpackTheme(bytes, { inflate });
  if (!r.ok) return { ok: false, errors: r.errors };
  return { ok: true, id: r.theme.id, json: dec.decode(r.json), images: r.images };
}

/** Validate, then write atomically. @param {Uint8Array} bytes */
function install(bytes) {
  const r = unpack(bytes);
  if (!r.ok || !r.id) return r;
  if (starterIds().includes(r.id)) return { ok: false, errors: [{ code: 'id-taken', path: 'id', params: { id: r.id } }] };
  mkdirSync(dir(), { recursive: true });
  const tmp = fileOf(r.id) + '.tmp';
  writeFileSync(tmp, bytes);
  renameSync(tmp, fileOf(r.id));
  log('info', 'ipc:theme', 'installed', { id: r.id, images: Object.keys(r.images || {}).length });
  return r;
}

/** @param {string} path */
function readTheme(path) {
  if (!/\.stacktheme$/i.test(path)) return null;
  if (statSync(path).size > PACK_LIMITS.file) return new Uint8Array(PACK_LIMITS.file + 1);
  return new Uint8Array(readFileSync(path));
}

/** @param {Electron.IpcMainInvokeEvent} e */
function fromApp(e) {
  if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw new Error('themes are only for the app page');
  return BrowserWindow.fromWebContents(e.sender);
}

/* the dialog's file-type name comes from the page, in the user's language */
const wordsOf = (/** @type {unknown} */ s) => String(s || '').slice(0, 80) || '.stacktheme';
/** @param {unknown} b */
const toBytes = (b) => (b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : null);
/** @param {any} p  {json: string, images?: Record<string, Uint8Array>} */
const packOf = (p) => packTheme(enc.encode(String(p?.json ?? '')), p?.images || {});

export function registerThemeIpc() {
  ipcMain.handle('stack:theme:list', (e) => {
    fromApp(e);
    /** @type {any[]} */
    const out = [];
    let names = [];
    try { names = readdirSync(dir()).filter((n) => n.endsWith('.stacktheme')); } catch { return out; }
    for (const n of names.sort()) {
      const r = unpack(new Uint8Array(readFileSync(join(dir(), n))));
      if (r.ok) out.push(r);
      else log('warn', 'ipc:theme', 'skipped a broken theme file', { file: n, errors: r.errors });
    }
    return out;
  });
  ipcMain.handle('stack:theme:install', (e, bytes) => {
    fromApp(e);
    const b = toBytes(bytes);
    return b ? install(b) : { ok: false, errors: [{ code: 'zip-not-zip', path: '' }] };
  });
  ipcMain.handle('stack:theme:install-path', (e, path) => {
    fromApp(e);
    const b = readTheme(String(path));
    return b ? install(b) : { ok: false, errors: [{ code: 'zip-not-zip', path: String(path) }] };
  });
  /* the editor's save: the same checks as an import */
  ipcMain.handle('stack:theme:save', (e, p) => (fromApp(e), install(packOf(p))));
  ipcMain.handle('stack:theme:remove', (e, id) => {
    fromApp(e);
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(String(id))) throw new Error('bad theme id');
    rmSync(fileOf(String(id)), { force: true });
  });
  ipcMain.handle('stack:theme:export', async (e, p) => {
    const win = fromApp(e);
    const bytes = packOf(p);
    if (!unpack(bytes).ok) throw new Error('refusing to export an invalid theme');
    const opts = { defaultPath: `${String(p?.id || 'theme')}.stacktheme`, filters: [{ name: wordsOf(p?.label), extensions: ['stacktheme'] }] };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    writeFileSync(r.filePath, bytes);
    log('info', 'ipc:theme', 'exported', { id: p?.id, bytes: bytes.length });
    return r.filePath;
  });
  ipcMain.handle('stack:theme:import-dialog', async (e, label) => {
    const win = fromApp(e);
    const opts = /** @type {Electron.OpenDialogOptions} */ ({ properties: ['openFile'], filters: [{ name: wordsOf(label), extensions: ['stacktheme'] }] });
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths[0]) return null;
    const b = readTheme(r.filePaths[0]);
    return b ? install(b) : { ok: false, errors: [{ code: 'zip-not-zip', path: r.filePaths[0] }] };
  });
}
