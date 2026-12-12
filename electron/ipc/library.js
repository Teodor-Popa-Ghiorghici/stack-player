/* Library IPC: the renderer reaches the library service (src/main/library/) only
   through 'stack:library:call' with a fixed method list. Events are pushed to every
   window on 'stack:library:event'. */
import { app, ipcMain, BrowserWindow } from 'electron';
import { createLibraryHost } from '../../src/main/library/host.js';
import { METHODS } from '../../src/main/library/methods.js';
import { userData, ROOT } from '../paths.js';
import { existsSync } from 'node:fs';
import { findFfmpeg } from '../../src/main/decode/args.js';
import { log } from '../log.js';
import { ORIGIN } from '../resolve.js';

/** @param {Electron.IpcMainInvokeEvent} e */
const fromApp = (e) => !!e.senderFrame?.url.startsWith(ORIGIN + '/');

/* coverFile returns disk paths: main-side only */
const RENDERER_METHODS = new Set(METHODS.filter((m) => m !== 'coverFile'));

export function registerLibraryIpc() {
  /* B12: the loudness scan decodes with the same FFmpeg as playback */
  const ffmpeg = findFfmpeg({ env: process.env, platform: process.platform, arch: process.arch, resourcesPath: process.resourcesPath, packaged: app.isPackaged, root: ROOT, exists: existsSync }).bin;
  const host = createLibraryHost({ dir: userData(), ffmpeg, log: (lvl, msg, data) => log(lvl, 'library', msg, data) });
  host.on((event, data) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('stack:library:event', event, data);
  });
  ipcMain.handle('stack:library:call', (e, method, args) => {
    if (!fromApp(e)) throw new Error('library calls are only for the app page');
    if (typeof method !== 'string' || !RENDERER_METHODS.has(method)) throw new Error(`unknown library method ${method}`);
    if (!Array.isArray(args)) throw new Error('library args must be an array');
    return host.call(method, args);
  });
  ipcMain.handle('stack:library:cover', (e, id, size) => {
    if (!fromApp(e)) throw new Error('library calls are only for the app page');
    return host.cover(String(id), Number(size) || 128);
  });
  app.on('will-quit', () => host.stop());
}
