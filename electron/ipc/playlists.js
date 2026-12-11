/* B16: the system's open and save pickers for playlist files (.m3u8, .m3u) and the
   listening-log export (.json). Only the app page may ask; the answer is a path or null.
   Reading and writing the file is the library service's job (src/main/library/playlists/). */
import { ipcMain, dialog, BrowserWindow, app } from 'electron';
import { join } from 'node:path';
import { ORIGIN } from '../resolve.js';

const FILTERS = /** @type {Record<string, Electron.FileFilter[]>} */ ({
  playlist: [{ name: 'M3U8', extensions: ['m3u8', 'm3u'] }],
  listens: [{ name: 'JSON', extensions: ['json'] }],
});

/** @param {Electron.IpcMainInvokeEvent} e */
const check = (e) => {
  if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw new Error('dialogs are only for the app page');
  return BrowserWindow.fromWebContents(e.sender);
};

export function registerPlaylistsIpc() {
  ipcMain.handle('stack:playlists:open', async (e) => {
    const win = check(e);
    const opts = /** @type {Electron.OpenDialogOptions} */ ({ properties: ['openFile'], filters: FILTERS.playlist });
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  ipcMain.handle('stack:playlists:save', async (e, kind, name) => {
    const win = check(e);
    const k = kind === 'listens' ? 'listens' : 'playlist';
    const base = String(name || '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 100) || 'playlist';
    const ext = k === 'listens' ? 'json' : 'm3u8';
    const opts = /** @type {Electron.SaveDialogOptions} */ ({ defaultPath: join(app.getPath('music'), `${base}.${ext}`), filters: FILTERS[k] });
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    return r.canceled || !r.filePath ? null : r.filePath;
  });
}
